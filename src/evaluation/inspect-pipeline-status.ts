import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { V0_EMBEDDING_MODEL } from "../embeddings/embedding-provider.js";
import { embeddingModelIdentity } from "../embeddings/embedding-model-identity.js";

const extractionRunId = process.argv[2];
if (!extractionRunId || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(extractionRunId)) {
  console.error("Uso: npm run corpus:status -- <EXTRACTION_RUN_ID>");
  process.exit(1);
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente.");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const extraction = await prisma.extractionRun.findUnique({
      where: { id: extractionRunId },
      select: {
        id: true, status: true, errorMessage: true,
        pages: { select: { id: true } },
        document: {
          select: {
            id: true, originalFilename: true,
            activeProcessingRunId: true, sha256: true,
          },
        },
        processingRuns: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true, status: true, errorMessage: true,
            chunkSize: true, chunkOverlap: true,
            chunks: { select: { id: true } },
          },
        },
      },
    });
    if (!extraction) throw new Error(`Extração não encontrada: ${extractionRunId}`);

    const model = embeddingModelIdentity(V0_EMBEDDING_MODEL);
    const embeddingModel = await prisma.embeddingModel.findUnique({
      where: {
        provider_modelName_dimensions_configHash: {
          provider: model.provider,
          modelName: model.modelName,
          dimensions: model.dimensions,
          configHash: model.configHash,
        },
      },
      select: { id: true },
    });

    const states = [];
    for (const run of extraction.processingRuns) {
      const chunkCount = run.chunks.length;
      const storedCount = embeddingModel
        ? await prisma.chunkEmbedding.count({
          where: {
            embeddingModelId: embeddingModel.id,
            chunk: { processingRunId: run.id },
          },
        }) : 0;
      states.push({
        processingRunId: run.id,
        chunkingStatus: run.status,
        chunkSize: run.chunkSize,
        chunkOverlap: run.chunkOverlap,
        chunkCount,
        embeddingsStored: storedCount,
        embeddingsExpected: chunkCount,
        indexed: run.status === "READY" && chunkCount > 0 && storedCount === chunkCount,
        published: extraction.document.activeProcessingRunId === run.id,
        errorMessage: run.errorMessage,
      });
    }

    const report = {
      document: extraction.document.originalFilename,
      documentId: extraction.document.id,
      sourceSha256: extraction.document.sha256,
      extractionRunId: extraction.id,
      extractionStatus: extraction.status,
      extractionError: extraction.errorMessage,
      extractedPages: extraction.pages.length,
      model: { provider: model.provider, modelName: model.modelName, dimensions: model.dimensions },
      processings: states,
    };
    console.log(JSON.stringify(report, null, 2));
    if (states.length === 0) {
      console.warn("Ainda não há ProcessingRun associada. Confira o worker de extração/chunking.");
    } else if (states.some((run) => run.chunkingStatus === "FAILED" || run.errorMessage)) {
      process.exitCode = 2;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
