-- Ensure pgvector exists in the development/shadow database before vector columns.
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('PENDING', 'QUEUED', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "ChunkLengthUnit" AS ENUM ('TOKEN', 'CHARACTER');

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "source_url" TEXT,
    "storage_key" TEXT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "mime_type" TEXT NOT NULL DEFAULT 'application/pdf',
    "size_bytes" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "active_processing_run_id" UUID,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extraction_runs" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'PENDING',
    "extractor_name" TEXT NOT NULL,
    "extractor_version" TEXT NOT NULL,
    "options" JSONB NOT NULL DEFAULT '{}',
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "extraction_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pages" (
    "id" UUID NOT NULL,
    "extraction_run_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "content_hash" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processing_runs" (
    "id" UUID NOT NULL,
    "extraction_run_id" UUID NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'PENDING',
    "chunking_strategy" TEXT NOT NULL,
    "strategy_version" TEXT NOT NULL,
    "chunk_size" INTEGER NOT NULL,
    "chunk_overlap" INTEGER NOT NULL,
    "chunk_unit" "ChunkLengthUnit" NOT NULL,
    "chunking_options" JSONB NOT NULL DEFAULT '{}',
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),

    CONSTRAINT "processing_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chunks" (
    "id" UUID NOT NULL,
    "processing_run_id" UUID NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chunk_spans" (
    "id" UUID NOT NULL,
    "chunk_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "span_index" INTEGER NOT NULL,
    "page_start_offset" INTEGER NOT NULL,
    "page_end_offset" INTEGER NOT NULL,
    "chunk_start_offset" INTEGER NOT NULL,
    "chunk_end_offset" INTEGER NOT NULL,

    CONSTRAINT "chunk_spans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "embedding_models" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "model_name" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL,
    "config_hash" VARCHAR(64) NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "embedding_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chunk_embeddings" (
    "id" UUID NOT NULL,
    "chunk_id" UUID NOT NULL,
    "embedding_model_id" UUID NOT NULL,
    "embedding" vector(1536) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chunk_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_sha256_idx" ON "documents"("sha256");

-- CreateIndex
CREATE INDEX "extraction_runs_document_id_created_at_idx" ON "extraction_runs"("document_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pages_extraction_run_id_number_key" ON "pages"("extraction_run_id", "number");

-- CreateIndex
CREATE INDEX "processing_runs_extraction_run_id_created_at_idx" ON "processing_runs"("extraction_run_id", "created_at");

-- CreateIndex
CREATE INDEX "processing_runs_status_idx" ON "processing_runs"("status");

-- CreateIndex
CREATE UNIQUE INDEX "chunks_processing_run_id_chunk_index_key" ON "chunks"("processing_run_id", "chunk_index");

-- CreateIndex
CREATE INDEX "chunk_spans_page_id_idx" ON "chunk_spans"("page_id");

-- CreateIndex
CREATE UNIQUE INDEX "chunk_spans_chunk_id_span_index_key" ON "chunk_spans"("chunk_id", "span_index");

-- CreateIndex
CREATE UNIQUE INDEX "embedding_models_provider_model_name_dimensions_config_hash_key" ON "embedding_models"("provider", "model_name", "dimensions", "config_hash");

-- CreateIndex
CREATE INDEX "chunk_embeddings_embedding_model_id_idx" ON "chunk_embeddings"("embedding_model_id");

-- CreateIndex
CREATE UNIQUE INDEX "chunk_embeddings_chunk_id_embedding_model_id_key" ON "chunk_embeddings"("chunk_id", "embedding_model_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_active_processing_run_id_fkey" FOREIGN KEY ("active_processing_run_id") REFERENCES "processing_runs"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pages" ADD CONSTRAINT "pages_extraction_run_id_fkey" FOREIGN KEY ("extraction_run_id") REFERENCES "extraction_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_runs" ADD CONSTRAINT "processing_runs_extraction_run_id_fkey" FOREIGN KEY ("extraction_run_id") REFERENCES "extraction_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_processing_run_id_fkey" FOREIGN KEY ("processing_run_id") REFERENCES "processing_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunk_spans" ADD CONSTRAINT "chunk_spans_chunk_id_fkey" FOREIGN KEY ("chunk_id") REFERENCES "chunks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunk_spans" ADD CONSTRAINT "chunk_spans_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunk_embeddings" ADD CONSTRAINT "chunk_embeddings_chunk_id_fkey" FOREIGN KEY ("chunk_id") REFERENCES "chunks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunk_embeddings" ADD CONSTRAINT "chunk_embeddings_embedding_model_id_fkey" FOREIGN KEY ("embedding_model_id") REFERENCES "embedding_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Validate textual offsets and chunking parameters at database level.
ALTER TABLE "chunk_spans"
ADD CONSTRAINT "chunk_spans_valid_page_offsets"
CHECK ("page_start_offset" >= 0 AND "page_end_offset" > "page_start_offset");

ALTER TABLE "chunk_spans"
ADD CONSTRAINT "chunk_spans_valid_chunk_offsets"
CHECK ("chunk_start_offset" >= 0 AND "chunk_end_offset" > "chunk_start_offset");

ALTER TABLE "processing_runs"
ADD CONSTRAINT "processing_runs_valid_chunking"
CHECK ("chunk_size" > 0 AND "chunk_overlap" >= 0 AND "chunk_overlap" < "chunk_size");

ALTER TABLE "embedding_models"
ADD CONSTRAINT "embedding_models_valid_dimensions"
CHECK ("dimensions" > 0);
