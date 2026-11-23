/**
 * Retrieval-only evaluation against FIVE pinned, fully indexed UFRRJ documents.
 * It never publishes, unpublishes, uploads, re-chunks or mutates the corpus.
 * --preflight is free; --run deliberately incurs 1 OpenAI query embedding/question.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { z } from "zod";
import { LazyOpenAIEmbeddingProvider } from "../embeddings/embedding-provider.token.js";
import { EmbeddingService } from "../embeddings/embedding.service.js";
import { embeddingModelIdentity, V0_VECTOR_DIMENSIONS } from "../embeddings/embedding-model-identity.js";
import { validateSourceSpans } from "../search/semantic-search.service.js";
import {
  evaluateQuestion, aggregateMetrics, normalizeEvidence,
  type EvaluationQuestion, type RetrievalResult,
} from "./retrieval-metrics.js";

const label = z.object({
  documentFilename: z.string().min(1),
  pageNumber: z.number().int().positive(),
  anchor: z.string().trim().min(4),
});
const schema = z.object({
  version: z.string().min(1),
  description: z.string().min(1),
  evaluationUnit: z.literal("document+page+evidence-anchor"),
  reviewStatus: z.string().min(1),
  k: z.literal(5),
  comparisonK: z.literal(10),
  expectedCorpus: z.array(z.object({
    filename: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i),
    pages: z.number().int().positive(),
    chunks: z.number().int().positive(),
  })).length(5),
  questions: z.array(z.object({
    id: z.string().min(1),
    query: z.string().trim().min(1).max(2000),
    category: z.string().min(1),
    relevant: z.array(label).min(1),
  })).min(1),
});
type CorpusSpec = z.infer<typeof schema>["expectedCorpus"][number];
type Prisma = PrismaClient;
interface PinnedRun {
  filename: string;
  documentId: string;
  sha256: string;
  processingRunId: string;
  extractionRunId: string;
  pages: { number: number; content: string }[];
  chunkCount: number;
}
interface RankedChunk {
  chunkId: string;
  processingRunId: string;
  chunkIndex: number;
  content: string;
  distance: number;
}
const input = resolve("evaluation/benchmark-real-v1.json");
const output = resolve(".test-results/real-retrieval-benchmark.json");

async function lockCorpus(
  prisma: Prisma, modelId: string, specs: CorpusSpec[],
): Promise<PinnedRun[]> {
  const selected: PinnedRun[] = [];
  for (const spec of specs) {
    const matches = await prisma.document.findMany({
      where: { originalFilename: spec.filename },
      select: { id: true, sha256: true },
    });
    if (matches.length !== 1) {
      throw new Error(`Corpus não isolado: ${spec.filename} possui ${matches.length} registros. Resolver duplicatas antes da avaliação.`);
    }
    const doc = matches[0];
    if (doc.sha256.toLowerCase() !== spec.sha256.toLowerCase()) {
      throw new Error(`SHA-256 diferente do baseline para ${spec.filename}. Não é seguro comparar as versões.`);
    }
    const candidates = await prisma.processingRun.findMany({
      where: {
        extractionRun: { documentId: doc.id, status: "READY" },
        status: "READY", chunkSize: 500, chunkOverlap: 100, chunkUnit: "CHARACTER",
      },
      select: {
        id: true, extractionRunId: true,
        _count: { select: { chunks: true } },
        extractionRun: { select: { pages: { select: { number: true, content: true } } } },
      },
    });
    const baseline = candidates.filter((run) =>
      run._count.chunks === spec.chunks && run.extractionRun.pages.length === spec.pages);
    if (baseline.length !== 1) {
      throw new Error(`Versão V0 ambígua/inexistente para ${spec.filename}: ${baseline.length} versões com ${spec.pages} páginas e ${spec.chunks} chunks (500/100). Nenhum índice foi alterado.`);
    }
    const run = baseline[0];
    const embedded = await prisma.chunkEmbedding.count({
      where: { embeddingModelId: modelId, chunk: { processingRunId: run.id } },
    });
    if (embedded !== spec.chunks) {
      throw new Error(`${spec.filename}: apenas ${embedded}/${spec.chunks} embeddings do modelo V0 armazenados.`);
    }
    selected.push({
      filename: spec.filename, documentId: doc.id, sha256: doc.sha256,
      processingRunId: run.id, extractionRunId: run.extractionRunId,
      pages: run.extractionRun.pages, chunkCount: spec.chunks,
    });
  }
  return selected;
}

function verifyLabels(
  dataset: z.infer<typeof schema>, pinned: PinnedRun[],
): void {
  const known = new Map(pinned.map((row) => [row.filename, row]));
  const ids = dataset.questions.map((q) => q.id);
  if (new Set(ids).size !== ids.length) throw new Error("IDs de questões duplicados.");
  if (new Set(dataset.expectedCorpus.map((d) => d.filename)).size !== 5) {
    throw new Error("O corpus precisa conter cinco nomes de arquivos distintos.");
  }
  const violations: string[] = [];
  for (const q of dataset.questions) {
    const references = new Set<string>();
    for (const evidence of q.relevant) {
      const doc = known.get(evidence.documentFilename);
      const page = doc?.pages.find((p) => p.number === evidence.pageNumber);
      if (!page || !normalizeEvidence(page.content).includes(normalizeEvidence(evidence.anchor))) {
        violations.push(`${q.id}: âncora ausente em ${evidence.documentFilename}, página ${evidence.pageNumber}: "${evidence.anchor}"`);
      }
      const key = JSON.stringify([evidence.documentFilename, evidence.pageNumber, normalizeEvidence(evidence.anchor)]);
      if (references.has(key)) violations.push(`${q.id}: evidência repetida.`);
      references.add(key);
    }
  }
  if (violations.length > 0) {
    throw new Error(`Preflight reprovado (${violations.length} ocorrência(s)). Nenhuma consulta paga foi iniciada:\n${violations.join("\n")}`);
  }
}

async function rankedSearch(
  prisma: Prisma, embeddingService: EmbeddingService, modelId: string,
  pinned: PinnedRun[], query: string, limit: number,
) {
  const vector = await embeddingService.embedQuery(query);
  const values = vector.map((num) => Math.fround(num));
  if (values.length !== V0_VECTOR_DIMENSIONS
      || values.some((value) => !Number.isFinite(value))
      || values.every((value) => value === 0)) {
    throw new Error("Embedding de consulta inválido.");
  }
  const literal = `[${values.join(",")}]`;
  const ids = pinned.map((r) => r.processingRunId).join(",");
  const rows = await prisma.$queryRaw<RankedChunk[]>`
    SELECT c.id::text AS "chunkId",
           c.processing_run_id::text AS "processingRunId",
           c.chunk_index AS "chunkIndex",
           c.content,
           (ce.embedding <=> ${literal}::vector(1536))::double precision AS distance
    FROM chunk_embeddings AS ce
    JOIN chunks AS c ON c.id = ce.chunk_id
    WHERE ce.embedding_model_id = ${modelId}::uuid
      AND c.processing_run_id = ANY(string_to_array(${ids}, ',')::uuid[])
      AND (ce.embedding <=> ${literal}::vector(1536)) IS NOT NULL
    ORDER BY (ce.embedding <=> ${literal}::vector(1536)), c.id
    LIMIT ${limit}
  `;
  const spans = await prisma.chunkSpan.findMany({
    where: { chunkId: { in: rows.map((row) => row.chunkId) } },
    orderBy: [{ chunkId: "asc" }, { spanIndex: "asc" }],
    select: {
      chunkId: true, spanIndex: true, pageStartOffset: true, pageEndOffset: true,
      chunkStartOffset: true, chunkEndOffset: true,
      page: { select: { id: true, number: true, content: true, extractionRunId: true } },
    },
  });
  const grouped = new Map<string, typeof spans>();
  for (const span of spans) {
    grouped.set(span.chunkId, [...(grouped.get(span.chunkId) ?? []), span]);
  }
  const byId = new Map(pinned.map((run) => [run.processingRunId, run]));
  return rows.map((row) => {
    const run = byId.get(row.processingRunId);
    if (!run) throw new Error("Resultado fora do corpus real congelado.");
    return {
      rank: 0, chunkId: row.chunkId, chunkIndex: row.chunkIndex,
      score: 1 - row.distance, filename: run.filename,
      result: {
        document: { originalFilename: run.filename },
        sources: validateSourceSpans(row.content, run.extractionRunId, grouped.get(row.chunkId) ?? []),
      } satisfies RetrievalResult,
    };
  });
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (!["--preflight", "--run"].includes(mode ?? "") || process.argv.length !== 3) {
    throw new Error("Uso: npm run eval:real:preflight (gratuito) ou npm run eval:real:run (26 embeddings de consulta pagos).");
  }
  const bytes = await readFile(input);
  const dataset = schema.parse(JSON.parse(bytes.toString("utf8")) as unknown);
  const datasetHash = createHash("sha256").update(bytes).digest("hex");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente.");
  const provider = new LazyOpenAIEmbeddingProvider();
  if (provider.model.dimensions !== V0_VECTOR_DIMENSIONS) throw new Error("Dimensões de embeddings incompatíveis.");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    await prisma.$connect();
    const identity = embeddingModelIdentity(provider.model);
    const model = await prisma.embeddingModel.findUnique({
      where: { provider_modelName_dimensions_configHash: {
        provider: identity.provider, modelName: identity.modelName,
        dimensions: identity.dimensions, configHash: identity.configHash,
      } },
      select: { id: true },
    });
    if (!model) throw new Error("Modelo de embeddings V0 ausente no banco.");
    const pinned = await lockCorpus(prisma, model.id, dataset.expectedCorpus);
    verifyLabels(dataset, pinned);
    const snapshot = pinned.map(({ filename, documentId, sha256, processingRunId, extractionRunId, chunkCount }) =>
      ({ filename, documentId, sha256, processingRunId, extractionRunId, chunkCount }));
    const goldCount = dataset.questions.reduce((n, q) => n + q.relevant.length, 0);
    const evidenceStatus = dataset.reviewStatus === "reviewed" ? "evidências aprovadas" : "evidências candidatas";
    console.log(`Preflight OK: ${pinned.length} PDFs reais, ${dataset.questions.length} perguntas, ${goldCount} ${evidenceStatus} e 521 chunks.`);
    console.log(`SHA-256 do benchmark: ${datasetHash}`);
    console.log(JSON.stringify(snapshot, null, 2));
    console.log(`Status de revisão humana: ${dataset.reviewStatus}`);
    if (mode === "--preflight") {
      console.log("Nenhuma chamada OpenAI, mudança de publicação ou indexação realizada.");
      return;
    }
    if (!process.env.OPENAI_API_KEY?.trim()) {
      throw new Error("OPENAI_API_KEY ausente. Nenhuma consulta paga iniciada.");
    }
    if (dataset.reviewStatus !== "reviewed") {
      throw new Error("O gabarito ainda é candidato. Revisar as âncoras e alterar reviewStatus para 'reviewed' antes de executar consultas pagas.");
    }
    const embeddings = new EmbeddingService(provider);
    const at5 = [];
    const at10 = [];
    const traces = [];
    for (const [index, question] of dataset.questions.entries()) {
      const hits = await rankedSearch(prisma, embeddings, model.id, pinned, question.query, dataset.comparisonK);
      at5.push(evaluateQuestion(question as EvaluationQuestion, hits.slice(0, dataset.k).map((h) => h.result), dataset.k));
      at10.push(evaluateQuestion(question as EvaluationQuestion, hits.map((h) => h.result), dataset.comparisonK));
      traces.push({
        id: question.id, category: question.category, query: question.query,
        at5: at5[index], at10: at10[index],
        rankedHits: hits.map((h, i) => ({
          rank: i + 1, chunkId: h.chunkId, chunkIndex: h.chunkIndex,
          filename: h.filename, score: h.score,
          pages: [...new Set(h.result.sources.map((s) => s.pageNumber))],
        })),
      });
      console.log(`${index + 1}/${dataset.questions.length} ${question.id} | Recall@5=${at5[index].recallAtK.toFixed(3)} | Recall@10=${at10[index].recallAtK.toFixed(3)}`);
    }
    const after = await lockCorpus(prisma, model.id, dataset.expectedCorpus);
    if (JSON.stringify(after.map((r) => r.processingRunId))
      !== JSON.stringify(pinned.map((r) => r.processingRunId))) {
      throw new Error("Versão do corpus mudou durante o benchmark. Resultado descartado.");
    }
    const report = {
      generatedAt: new Date().toISOString(), evaluationMode: "isolated-unpublished-real-corpus",
      datasetVersion: dataset.version, datasetSha256: datasetHash,
      reviewStatus: dataset.reviewStatus, model: provider.model,
      corpus: snapshot, summaryAt5: aggregateMetrics(at5, dataset.k),
      summaryAt10: aggregateMetrics(at10, dataset.comparisonK), perQuestion: traces,
      limitations: [
        "Métricas sobre âncoras humanas anotadas; não avaliam respostas do agente.",
        "Recuperação de página não garante que relações de células em tabelas foram preservadas.",
        "A comparação K=5 vs K=10 usa os mesmos resultados top-10, sem embeddings duplicados.",
        "Execução isolada: consulta apenas os cinco ProcessingRuns V0 selecionados, independentemente de publicação no MCP.",
      ],
    };
    await mkdir(resolve(".test-results"), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify({ top5: report.summaryAt5, top10: report.summaryAt10 }, null, 2));
    console.log(`Relatório: ${output}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
