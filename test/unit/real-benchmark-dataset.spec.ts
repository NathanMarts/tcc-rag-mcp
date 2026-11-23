import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface CorpusDocument {
  filename: string;
  sha256: string;
  pages: number;
  chunks: number;
}

interface CandidateQuestion {
  id: string;
  query: string;
  relevant: { documentFilename: string; pageNumber: number; anchor: string }[];
}

interface RealBenchmark {
  reviewStatus: string;
  reviewedAt: string;
  reviewedByRole: string;
  expectedCorpus: CorpusDocument[];
  questions: CandidateQuestion[];
}

const benchmark = JSON.parse(
  readFileSync(resolve("evaluation/benchmark-real-v1.json"), "utf8"),
) as RealBenchmark;
const inspection = readFileSync(
  resolve("evaluation/real-corpus-inspection-2026-11-22.md"), "utf8",
);

describe("Benchmark real: integridade do gabarito aprovado", () => {
  it("fixa cinco documentos únicos com hashes SHA-256 idênticos aos do relatório de inspeção", () => {
    expect(benchmark.expectedCorpus).toHaveLength(5);
    expect(new Set(benchmark.expectedCorpus.map((doc) => doc.filename)).size).toBe(5);
    for (const doc of benchmark.expectedCorpus) {
      expect(doc.sha256).toMatch(/^[0-9a-f]{64}$/i);
      const row = inspection.split("\n").find((line) =>
        line.includes(`| \`${doc.filename}\` |`));
      expect(row, `Arquivo não encontrado no relatório: ${doc.filename}`).toBeDefined();
      const sourceHash = row?.match(/`([0-9a-f]{64})`/)?.[1];
      expect(doc.sha256, `Hash divergente em ${doc.filename}`).toBe(sourceHash);
      expect(doc.pages).toBeGreaterThan(0);
      expect(doc.chunks).toBeGreaterThan(0);
    }
  });

  it("mantém questões rastreáveis com aprovação explícita do pesquisador", () => {
    expect(benchmark.reviewStatus).toBe("reviewed");
    expect(benchmark.reviewedAt).toBe("2026-11-23");
    expect(benchmark.reviewedByRole).toBe("pesquisador responsável pelo TCC");
    expect(benchmark.questions).toHaveLength(26);
    expect(new Set(benchmark.questions.map((q) => q.id)).size).toBe(26);
    const known = new Set(benchmark.expectedCorpus.map((d) => d.filename));
    expect(benchmark.questions.reduce((count, q) => count + q.relevant.length, 0)).toBe(29);
    for (const question of benchmark.questions) {
      expect(question.query.trim().length).toBeGreaterThan(3);
      for (const evidence of question.relevant) {
        expect(known.has(evidence.documentFilename)).toBe(true);
        const doc = benchmark.expectedCorpus.find((d) => d.filename === evidence.documentFilename)!;
        expect(evidence.pageNumber).toBeGreaterThanOrEqual(1);
        expect(evidence.pageNumber).toBeLessThanOrEqual(doc.pages);
        expect(evidence.anchor.trim().length).toBeGreaterThan(3);
      }
    }
  });
});
