import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { z } from "zod";
import { CorpusSearchService } from "../search/corpus-search.service.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { LazyOpenAIEmbeddingProvider } from "../embeddings/embedding-provider.token.js";
import {
  evaluateQuestion, aggregateMetrics, normalizeEvidence,
  type EvaluationQuestion, type QuestionMetrics,
} from "./retrieval-metrics.js";

const evidenceSchema = z.object({
  documentFilename: z.string().min(1),
  pageNumber: z.number().int().positive(),
  anchor: z.string().trim().min(4),
});
const benchmarkSchema = z.object({
  version: z.string().min(1),
  description: z.string().min(1),
  evaluationUnit: z.literal("document+page+evidence-anchor"),
  k: z.number().int().min(1).max(20),
  questions: z.array(z.object({
    id: z.string().trim().min(1),
    query: z.string().trim().min(1).max(2000),
    relevant: z.array(evidenceSchema).min(1),
  })).min(1),
});

const DATASET = resolve("evaluation/benchmark-v0.json");
const OUTPUT = resolve(".test-results/retrieval-benchmark.json");
const COMPARE_OUTPUT = resolve(".test-results/retrieval-compare-k.json");

function printHelp(): never {
  throw new Error(
    "Execute: npm run eval:preflight (sem custo), npm run eval:run ou npm run eval:compare-k (buscas pagas).",
  );
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode !== "--preflight" && mode !== "--run" && mode !== "--compare-k") printHelp();
  const bytes = await readFile(DATASET);
  const dataset = benchmarkSchema.parse(JSON.parse(bytes.toString("utf8")) as unknown);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const ids = dataset.questions.map((question) => question.id);
  if (new Set(ids).size !== ids.length) throw new Error("IDs de perguntas duplicados no benchmark.");

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada no .env.");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await prisma.$connect();
    const provider = new LazyOpenAIEmbeddingProvider();
    const search = new CorpusSearchService(prisma as never, new EmbeddingService(provider));
    const inventory = await search.listActiveDocuments();
    if (inventory.truncated) {
      throw new Error("Acervo maior que 100 documentos: inventário truncado; avaliação não executada.");
    }

    const filenames = Array.from(
      new Set(dataset.questions.flatMap((question) =>
        question.relevant.map((evidence) => evidence.documentFilename))),
    );
    for (const file of filenames) {
      const candidates = inventory.documents.filter((doc) => doc.originalFilename === file);
      if (candidates.length !== 1) {
        throw new Error(
          `Esperado exatamente um documento ativo "${file}", encontrado(s): ${candidates.length}.`,
        );
      }
    }
    const activeDocuments = await prisma.document.findMany({
      // Capture every searchable document, including distractors not in the gold labels.
      where: { id: { in: inventory.documents.map((document) => document.documentId) } },
      select: {
        id: true, originalFilename: true,
        activeProcessingRun: { select: { id: true, extractionRunId: true } },
      },
    });
    if (activeDocuments.length !== inventory.documents.length) {
      throw new Error("Inventário mudou durante o preflight; refaça o experimento.");
    }
    const byFilename = new Map(activeDocuments.map((document) =>
      [document.originalFilename, document] as const));
    const extractionIds = activeDocuments.map((document) => {
      if (!document.activeProcessingRun) {
        throw new Error(`Documento sem versão ativa: ${document.originalFilename}`);
      }
      return document.activeProcessingRun.extractionRunId;
    });
    const pages = await prisma.page.findMany({
      where: { extractionRunId: { in: extractionIds } },
      select: { number: true, content: true, extractionRunId: true },
    });
    for (const question of dataset.questions) {
      for (const expected of question.relevant) {
        const doc = byFilename.get(expected.documentFilename);
        const extractionRunId = doc?.activeProcessingRun?.extractionRunId;
        const matchingPage = pages.find((page) =>
          page.extractionRunId === extractionRunId && page.number === expected.pageNumber);
        if (!matchingPage || !normalizeEvidence(matchingPage.content)
          .includes(normalizeEvidence(expected.anchor))) {
          throw new Error(
            `Gabarito inválido em ${question.id}: "${expected.anchor}" não consta da página ${expected.pageNumber} de ${expected.documentFilename}. Nenhuma consulta paga foi iniciada.`,
          );
        }
      }
      const keys = question.relevant.map((item) => JSON.stringify([
        item.documentFilename, item.pageNumber, normalizeEvidence(item.anchor),
      ]));
      if (keys.length !== new Set(keys).size) {
        throw new Error(`Evidências repetidas em ${question.id}.`);
      }
    }

    const activeCorpus = activeDocuments
      .map((document) => ({
        documentId: document.id,
        originalFilename: document.originalFilename,
        processingRunId: document.activeProcessingRun!.id,
      }))
      .sort((a, b) => a.documentId.localeCompare(b.documentId));
    const snapshot = Object.fromEntries(activeCorpus.map((document) => [
      document.documentId, document.processingRunId,
    ]));
    const uniqueGold = dataset.questions.reduce((count, q) => count + q.relevant.length, 0);
    console.log(`Preflight OK: ${dataset.questions.length} perguntas, ${uniqueGold} evidências e ${inventory.total} documento(s) ativos.`);
    console.log(`Modelo: ${provider.model.modelName} (${provider.model.dimensions} dimensões), K=${dataset.k}`);
    console.log(`SHA-256 do benchmark: ${hash}`);
    if (mode === "--preflight") {
      console.log("Nenhuma chamada à API OpenAI foi realizada.");
      return;
    }

    if (!process.env.OPENAI_API_KEY?.trim()) {
      throw new Error("OPENAI_API_KEY ausente. Nenhuma busca foi iniciada.");
    }
    const comparingK = mode === "--compare-k";
    const comparisonK = 10;
    const metrics: QuestionMetrics[] = [];
    const metricsAt10: QuestionMetrics[] = [];
    const rankedTraces: Array<Array<{
      rank: number;
      chunkId: string;
      filename: string;
      pages: number[];
      score: number;
    }>> = [];
    for (const [i, question] of dataset.questions.entries()) {
      const started = performance.now();
      const answer = await search.search(question.query, comparingK ? comparisonK : dataset.k);
      // The paired K=5 score is computed only on the first five returned hits.
      const scored = evaluateQuestion(question as EvaluationQuestion, answer.results.slice(0, dataset.k), dataset.k);
      metrics.push(scored);
      if (comparingK) {
        metricsAt10.push(evaluateQuestion(question as EvaluationQuestion, answer.results, comparisonK));
      }
      rankedTraces.push(answer.results.map((hit, index) => ({
        rank: index + 1,
        chunkId: hit.chunkId,
        filename: hit.document.originalFilename,
        pages: [...new Set(hit.sources.map((source) => source.pageNumber))],
        score: hit.score,
      })));
      console.log(
        `${String(i + 1).padStart(2, "0")}/${dataset.questions.length} ${question.id} | Recall@${dataset.k}=${scored.recallAtK.toFixed(3)} | RR@${dataset.k}=${scored.reciprocalRankAtK.toFixed(3)}${comparingK ? ` | Recall@10=${metricsAt10[i].recallAtK.toFixed(3)} | RR@10=${metricsAt10[i].reciprocalRankAtK.toFixed(3)}` : ""} | ${Math.round(performance.now() - started)}ms`,
      );
    }
    // The global search consults the live active corpus. A mid-run publication
    // change would invalidate the comparison; detect it before reporting results.
    const endInventory = await search.listActiveDocuments();
    const endDocs = await prisma.document.findMany({
      where: { id: { in: endInventory.documents.map((document) => document.documentId) } },
      select: { id: true, activeProcessingRunId: true },
    });
    const endSnapshot = Object.fromEntries(endDocs.map((document) => [
      document.id, document.activeProcessingRunId,
    ]));
    if (endInventory.truncated || endInventory.total !== inventory.total
      || JSON.stringify(endSnapshot, Object.keys(endSnapshot).sort())
        !== JSON.stringify(snapshot, Object.keys(snapshot).sort())) {
      throw new Error("O acervo ativo mudou durante as consultas; resultados descartados. Repita em corpus estável.");
    }
    const summary = aggregateMetrics(metrics, dataset.k);
    const summaryAt10 = comparingK ? aggregateMetrics(metricsAt10, comparisonK) : null;
    const report = {
      generatedAt: new Date().toISOString(),
      datasetVersion: dataset.version,
      datasetSha256: hash,
      evaluationUnit: dataset.evaluationUnit,
      model: provider.model,
      activeProcessingRunIds: snapshot,
      activeCorpus,
      summary,
      ...(comparingK ? { summaryAt10, evaluationMode: "paired-k5-k10-single-embedding-per-question" } : {}),
      perQuestion: metrics.map((row, index) => ({
        ...row,
        query: dataset.questions[index].query,
        ...(comparingK ? { at10: metricsAt10[index] } : {}),
        rankedHits: rankedTraces[index],
      })),
      limitations: [
        "Recall@K cobre âncoras de evidência anotadas, não todas as evidências possíveis.",
        "MRR@K usa a posição do primeiro chunk com evidência anotada.",
        "Essas métricas não avaliam correção das respostas do agente, citações geradas ou recusa em perguntas sem evidência.",
        "O conjunto sintético é pequeno e não pode ser extrapolado para documentos reais da UFRRJ.",
      ],
    };
    const output = comparingK ? COMPARE_OUTPUT : OUTPUT;
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log("\nResultados de recuperação:");
    console.log(JSON.stringify({ top5: summary, ...(comparingK ? { top10: summaryAt10 } : {}) }, null, 2));
    console.log(`Relatório salvo em: ${output}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Falha inesperada na avaliação.");
  process.exitCode = 1;
});
