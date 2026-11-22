import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { CorpusSearchService } from "../search/corpus-search.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { LazyOpenAIEmbeddingProvider } from "../embeddings/embedding-provider.token.js";
import {
  evaluateQuestion, matchesEvidence, normalizeEvidence,
  type EvaluationQuestion, type EvidenceLabel, type RetrievalResult,
} from "./retrieval-metrics.js";

const DATASET = resolve("evaluation/benchmark-v0.json");
const OUTPUT = resolve(".test-results/q11-diagnostic.json");
const K_VALUES = [5, 10, 20] as const;

// Formulated before inspecting the results. One distinct subject per query;
// do not place the answer or exact gold anchor into the user-facing query.
const SUBQUERIES = [
  "O que foi aprovado sobre o ajuste de matrícula na ata de calendário acadêmico?",
  "O que foi aprovado sobre digitalização do acervo na reunião da biblioteca?",
] as const;

interface Dataset {
  version: string;
  questions: EvaluationQuestion[];
}

function assertGold(question: EvaluationQuestion, pages: readonly {
  extractionRunId: string; number: number; content: string;
}[], documentRuns: ReadonlyMap<string, string>): void {
  if (question.relevant.length !== 2) throw new Error("Q11 deve ter exatamente duas evidências.");
  for (const gold of question.relevant) {
    const extractionRunId = documentRuns.get(gold.documentFilename);
    if (!extractionRunId || !pages.some((page) =>
      page.extractionRunId === extractionRunId
      && page.number === gold.pageNumber
      && normalizeEvidence(page.content).includes(normalizeEvidence(gold.anchor)))) {
      throw new Error(`Evidência não validada no banco: ${gold.documentFilename}, página ${gold.pageNumber}. Não consumir créditos.`);
    }
  }
}

function trace(results: readonly (RetrievalResult & {
  chunkId: string; score: number;
})[], relevant: readonly EvidenceLabel[]) {
  return results.map((hit, index) => ({
    rank: index + 1,
    filename: hit.document.originalFilename,
    pages: [...new Set(hit.sources.map((src) => src.pageNumber))],
    similarity: hit.score,
    chunkId: hit.chunkId,
    matchesGold: relevant.flatMap((gold, goldIndex) =>
      matchesEvidence(hit, gold) ? [goldIndex + 1] : []),
  }));
}

function corpusSnapshot(documents: readonly {
  documentId: string; originalFilename: string;
}[], rows: readonly { id: string; activeProcessingRunId: string | null }[]) {
  const idToRun = new Map(rows.map((row) => [row.id, row.activeProcessingRunId]));
  return documents.map((document) => ({
    id: document.documentId,
    filename: document.originalFilename,
    processingRunId: idToRun.get(document.documentId) ?? null,
  })).sort((a, b) => a.id.localeCompare(b.id));
}

async function main(): Promise<void> {
  if (process.argv.length !== 2) throw new Error("Execute npm run eval:diagnose-q11.");
  const bytes = await readFile(DATASET);
  const parsed = JSON.parse(bytes.toString("utf8")) as Dataset;
  const question = parsed.questions.find((item) => item.id === "Q11");
  if (!question?.query || question.relevant.length !== 2) {
    throw new Error("Q11 com duas evidências obrigatórias não encontrada no benchmark.");
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente.");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await prisma.$connect();
    const provider = new LazyOpenAIEmbeddingProvider();
    const service = new CorpusSearchService(prisma as never, new EmbeddingService(provider));
    const before = await service.listActiveDocuments();
    if (before.truncated || before.total === 0) {
      throw new Error("Inventário vazio ou truncado; avaliação interrompida.");
    }

    const documents = await prisma.document.findMany({
      where: { id: { in: before.documents.map((doc) => doc.documentId) } },
      select: {
        id: true, activeProcessingRunId: true, originalFilename: true,
        activeProcessingRun: { select: { extractionRunId: true } },
      },
    });
    if (documents.length !== before.documents.length) {
      throw new Error("O acervo mudou durante o preflight.");
    }
    const documentRuns = new Map(documents.map((doc) =>
      [doc.originalFilename, doc.activeProcessingRun?.extractionRunId ?? ""]));
    const pages = await prisma.page.findMany({
      where: {
        extractionRunId: { in: documents.flatMap((doc) =>
          doc.activeProcessingRun ? [doc.activeProcessingRun.extractionRunId] : []) },
      },
      select: { extractionRunId: true, number: true, content: true },
    });
    assertGold(question, pages, documentRuns);
    const snapshotBefore = corpusSnapshot(before.documents, documents);
    console.log("Preflight Q11 OK: 2 evidências verificadas, " + before.total + " documentos ativos.");
    if (!process.env.OPENAI_API_KEY?.trim()) {
      throw new Error("OPENAI_API_KEY ausente; nenhuma chamada paga realizada.");
    }
    console.log("Executando 3 embeddings de consulta: 1 pergunta original + 2 perguntas decompostas.");

    const startedOriginal = performance.now();
    const original = await service.search(question.query, 20);
    const originalElapsedMs = Math.round(performance.now() - startedOriginal);
    const topK = K_VALUES.map((k) => ({
      k,
      ...evaluateQuestion(question, original.results, k),
    }));

    const decomposed = [];
    for (const [index, query] of SUBQUERIES.entries()) {
      const subQuestion: EvaluationQuestion = {
        id: `Q11-P${index + 1}`, query, relevant: [question.relevant[index]],
      };
      const started = performance.now();
      const response = await service.search(query, 5);
      decomposed.push({
        ...evaluateQuestion(subQuestion, response.results, 5),
        query,
        elapsedMs: Math.round(performance.now() - started),
        rankedHits: trace(response.results, question.relevant),
      });
    }

    const after = await service.listActiveDocuments();
    const endRows = await prisma.document.findMany({
      where: { id: { in: after.documents.map((doc) => doc.documentId) } },
      select: { id: true, activeProcessingRunId: true },
    });
    const snapshotAfter = corpusSnapshot(after.documents, endRows);
    if (after.truncated || JSON.stringify(snapshotBefore) !== JSON.stringify(snapshotAfter)) {
      throw new Error("Acervo ativo mudou durante o diagnóstico; descarte os resultados.");
    }

    const report = {
      generatedAt: new Date().toISOString(),
      purpose: "Exploratory diagnostic Q11, not a second independent benchmark",
      datasetSha256: createHash("sha256").update(bytes).digest("hex"),
      model: provider.model,
      activeCorpus: snapshotBefore,
      expectedEvidence: question.relevant,
      original: {
        query: question.query,
        embeddingsCalls: 1,
        elapsedMs: originalElapsedMs,
        metricsAtK: topK,
        rankedHits: trace(original.results, question.relevant),
      },
      decomposed: {
        embeddingsCalls: 2,
        topKPerSubquery: 5,
        subqueries: decomposed,
        evidenceRecovered: decomposed.reduce((count, row) =>
          count + row.retrievedRelevantCount, 0),
        recallAcrossTwoQueries: decomposed.reduce((count, row) =>
          count + row.retrievedRelevantCount, 0) / question.relevant.length,
      },
      caveats: [
        "A comparação top-5/10/20 utiliza um único embedding e fatias de um mesmo ranking top-20.",
        "As duas consultas decompostas geram duas chamadas adicionais e recuperam até 10 chunks; esse orçamento é diferente de uma única consulta top-5.",
        "Os tempos incluem o banco e, por consulta, a geração do embedding; não medem preço cobrado pela OpenAI.",
        "Experimento exploratório no conjunto sintético; não substitui avaliação num conjunto de teste independente.",
      ],
    };
    await mkdir(dirname(OUTPUT), { recursive: true });
    await writeFile(OUTPUT, JSON.stringify(report, null, 2) + "\n", "utf8");

    console.log("\nConsulta original: " + question.query);
    for (const result of topK) {
      console.log(`  Top-${result.k}: Recall=${result.recallAtK.toFixed(3)}, RR=${result.reciprocalRankAtK.toFixed(3)}, evidências=${result.retrievedRelevantCount}/2`);
    }
    console.log("\nConsultas decompostas:");
    for (const part of decomposed) {
      console.log(`  ${part.id}: Recall@5=${part.recallAtK.toFixed(3)}, RR=${part.reciprocalRankAtK.toFixed(3)}, ${part.elapsedMs}ms`);
    }
    console.log(`  Cobertura conjunta: ${report.decomposed.evidenceRecovered}/2 (${report.decomposed.recallAcrossTwoQueries.toFixed(3)})`);
    console.log(`\nRelatório: ${OUTPUT}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Falha no diagnóstico.");
  process.exitCode = 1;
});
