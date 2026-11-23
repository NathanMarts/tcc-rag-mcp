/**
 * Inspect missed REAL-corpus gold evidence without new OpenAI calls.
 * Reads the saved paid Top-10 benchmark report and the already-indexed
 * processing runs, never creates embeddings, jobs or publications.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { z } from "zod";
import { normalizeEvidence } from "./retrieval-metrics.js";

const evidence = z.object({
  documentFilename: z.string().min(1),
  pageNumber: z.number().int().positive(),
  anchor: z.string().min(1),
});
const datasetSchema = z.object({
  questions: z.array(z.object({
    id: z.string().min(1),
    query: z.string().min(1),
    relevant: z.array(evidence).min(1),
  })).min(1),
  expectedCorpus: z.array(z.object({
    filename: z.string().min(1), sha256: z.string().length(64),
    chunks: z.number().int().positive(),
  })).min(1),
});
const reportSchema = z.object({
  datasetSha256: z.string().length(64),
  corpus: z.array(z.object({
    filename: z.string(), documentId: z.string(), sha256: z.string(),
    processingRunId: z.string(), extractionRunId: z.string(), chunkCount: z.number(),
  })),
  perQuestion: z.array(z.object({
    id: z.string(), query: z.string(),
    at5: z.object({ recallAtK: z.number(), missing: z.array(evidence) }),
    at10: z.object({ recallAtK: z.number(), missing: z.array(evidence) }),
    rankedHits: z.array(z.object({
      rank: z.number(), chunkId: z.string(), chunkIndex: z.number(),
      filename: z.string(), score: z.number(), pages: z.array(z.number()),
    })),
  })).min(1),
});
type Evidence = z.infer<typeof evidence>;

const datasetPath = resolve("evaluation/benchmark-real-v1.json");
const reportPath = resolve(".test-results/real-retrieval-benchmark.json");
const outputPath = resolve(".test-results/real-retrieval-diagnostic.json");

async function main(): Promise<void> {
  if (process.argv.length !== 2) throw new Error("Uso: npm run eval:real:diagnose (não usa OpenAI).");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada no .env.");
  const bytes = await readFile(datasetPath);
  const dataset = datasetSchema.parse(JSON.parse(bytes.toString("utf8")) as unknown);
  const report = reportSchema.parse(JSON.parse(await readFile(reportPath, "utf8")) as unknown);
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== report.datasetSha256) {
    throw new Error("Dataset diferente da medição: SHA-256 não coincide. Preserve o relatório e gabarito originais.");
  }
  const specs = new Map(dataset.expectedCorpus.map((x) => [x.filename, x]));
  const runs = new Map(report.corpus.map((x) => [x.filename, x]));
  if (runs.size !== dataset.expectedCorpus.length || report.corpus.length !== runs.size) {
    throw new Error("Conjunto de PDFs do relatório difere do benchmark.");
  }
  for (const [name, spec] of specs) {
    const run = runs.get(name);
    if (!run || run.sha256 !== spec.sha256 || run.chunkCount !== spec.chunks) {
      throw new Error(`Corpus divergente do benchmark: ${name}`);
    }
  }
  const questions = new Map(dataset.questions.map((q) => [q.id, q]));
  if (report.perQuestion.length !== dataset.questions.length) {
    throw new Error("Quantidade de perguntas difere entre benchmark e relatório.");
  }
  const misses = report.perQuestion.filter((q) => q.at5.missing.length > 0);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    await prisma.$connect();
    const inspectedRuns = [...new Set(misses.flatMap((row) => row.at5.missing.map((item) => {
      const pinned = runs.get(item.documentFilename);
      if (!pinned) throw new Error(`PDF desconhecido no ranking: ${item.documentFilename}`);
      return pinned.processingRunId;
    })))];
    const persisted = await prisma.document.findMany({
      where: { id: { in: report.corpus.map((x) => x.documentId) } },
      select: {
        id: true, originalFilename: true, sha256: true,
        extractions: { select: {
          id: true, status: true,
          processingRuns: { select: { id: true, status: true } },
        } },
      },
    });
    for (const run of report.corpus) {
      const doc = persisted.find((x) => x.id === run.documentId);
      const extraction = doc?.extractions.find((x) => x.id === run.extractionRunId);
      if (!doc || doc.originalFilename !== run.filename || doc.sha256 !== run.sha256
          || extraction?.status !== "READY"
          || !extraction.processingRuns.some((p) => p.id === run.processingRunId && p.status === "READY")) {
        throw new Error(`Versão processada não é mais a mesma do relatório: ${run.filename}`);
      }
    }

    const chunks = await prisma.chunk.findMany({
      where: { processingRunId: { in: inspectedRuns } },
      select: {
        id: true, chunkIndex: true, processingRunId: true, content: true,
        spans: {
          orderBy: { spanIndex: "asc" },
          select: {
            pageStartOffset: true, pageEndOffset: true,
            page: { select: { number: true, content: true, extractionRunId: true } },
          },
        },
      },
    });
    const chunksById = new Map(chunks.map((c) => [c.id, c]));
    for (const runId of inspectedRuns) {
      const run = report.corpus.find((x) => x.processingRunId === runId)!;
      const count = chunks.filter((c) => c.processingRunId === runId).length;
      if (count !== run.chunkCount) {
        throw new Error(`Contagem de chunks alterada para ${run.filename}: ${count}/${run.chunkCount}`);
      }
    }

    const checked = misses.map((row) => {
      const q = questions.get(row.id);
      if (!q || q.query !== row.query) throw new Error(`Consulta alterada: ${row.id}`);
      const evidenceChecks = row.at5.missing.map((gold: Evidence) => {
        const run = runs.get(gold.documentFilename);
        if (!run) throw new Error(`PDF ausente: ${gold.documentFilename}`);
        const needle = normalizeEvidence(gold.anchor);
        const eligible = chunks.filter((chunk) => chunk.processingRunId === run.processingRunId);
        const fullAnchor = eligible.filter((chunk) =>
          chunk.spans.some((span) =>
            span.page.number === gold.pageNumber && span.page.extractionRunId === run.extractionRunId
            && normalizeEvidence(span.page.content.slice(span.pageStartOffset, span.pageEndOffset)).includes(needle),
          ));
        const top10Matching = row.rankedHits.filter((hit) => fullAnchor.some((chunk) => chunk.id === hit.chunkId));
        const pageMatches = row.rankedHits.filter((hit) =>
          hit.filename === gold.documentFilename && hit.pages.includes(gold.pageNumber));
        const outcome = top10Matching.length > 0 ? "RECOVERED_IN_TOP10"
          : fullAnchor.length > 0 ? "GOLD_CHUNK_EXISTS_OUTSIDE_TOP10"
          : "NO_SINGLE_CHUNK_SOURCE_SPAN_CONTAINS_ANCHOR";
        return {
          gold, outcome,
          candidateChunkCount: fullAnchor.length,
          candidateChunks: fullAnchor.map((chunk) => ({ id: chunk.id, chunkIndex: chunk.chunkIndex })),
          top10GoldRanks: top10Matching.map((hit) => hit.rank),
          top10SamePdfPageRanks: pageMatches.map((hit) => hit.rank),
        };
      });
      const rankedTop10 = row.rankedHits.map((hit) => {
        const chunk = chunksById.get(hit.chunkId);
        return {
          ...hit,
          // Only examined runs are loaded; unrelated distractors are intentionally omitted.
          preview: chunk ? normalizeEvidence(chunk.content).slice(0, 180) : null,
          containsAtLeastOneGoldAnchor: row.at5.missing.some((gold) => {
            if (!chunk || hit.filename !== gold.documentFilename) return false;
            return chunk.spans.some((span) => span.page.number === gold.pageNumber
              && normalizeEvidence(span.page.content.slice(span.pageStartOffset, span.pageEndOffset))
                .includes(normalizeEvidence(gold.anchor)));
          }),
        };
      });
      return {
        id: row.id, query: row.query,
        recallAt5: row.at5.recallAtK, recallAt10: row.at10.recallAtK,
        evidenceChecks, rankedTop10,
      };
    });

    const out = {
      analyzedAt: new Date().toISOString(), datasetSha256: hash,
      sourceReport: ".test-results/real-retrieval-benchmark.json",
      analyzedQuestions: checked.length,
      results: checked,
      caution: [
        "Sem requisições OpenAI nem novos rankings: apenas o top-10 salvo e o índice local.",
        "A âncora ausente em ChunkSpan pode estar fragmentada ou com outra representação semântica.",
        "Mesmo um chunk contendo a âncora exata pode não preservar a relação semântica de tabela.",
        "Este diagnóstico não afirma se a resposta final do agente seria correta.",
      ],
    };
    await mkdir(resolve(".test-results"), { recursive: true });
    await writeFile(outputPath, JSON.stringify(out, null, 2) + "\n", "utf8");
    console.log(`Diagnóstico gratuito: ${checked.length} perguntas com evidências faltantes no Top-5.`);
    for (const row of checked) {
      console.log(`\n${row.id} | Recall@5=${row.recallAt5} | Recall@10=${row.recallAt10}`);
      for (const check of row.evidenceChecks) {
        console.log(`  ${check.outcome}: ${check.gold.documentFilename}, página ${check.gold.pageNumber}; ${check.candidateChunkCount} chunk(s) com âncora; Top-10 gold: [${check.top10GoldRanks.join(",")}]; mesma página: [${check.top10SamePdfPageRanks.join(",")}]`);
        if (check.candidateChunks.length > 0) {
          console.log(`  Chunks gold (índices): [${check.candidateChunks.map((x) => x.chunkIndex).join(",")}]`);
        }
      }
      console.log("  Ranking Top-10: " + row.rankedTop10.map((hit) =>
        `#${hit.rank} ${hit.filename.replace(/^ufrrj_/, "").replace(/\.pdf$/i, "")} p.${hit.pages.join("+")}`
      ).join("; "));
    }
    console.log(`\nRelatório detalhado: ${outputPath}`);
    console.log("Nenhum embedding novo foi gerado; nenhuma publicação foi alterada.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
