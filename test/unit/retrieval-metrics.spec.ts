import { describe, expect, it } from "vitest";
import {
  aggregateMetrics, evaluateQuestion, matchesEvidence, normalizeEvidence,
  type EvaluationQuestion, type RetrievalResult,
} from "../../src/evaluation/retrieval-metrics.js";

const evidence = { documentFilename: "ata-08.pdf", pageNumber: 2, anchor: "7 votos favoráveis" };
const question: EvaluationQuestion = {
  id: "Q01", query: "Quantos votos aprovaram o calendário?", relevant: [evidence],
};
const result = (filename: string, page: number, excerpt: string): RetrievalResult => ({
  document: { originalFilename: filename },
  sources: [{ pageNumber: page, excerpt }],
});

describe("Métricas de recuperação — evidências anotadas", () => {
  it("normaliza espaços, capitalização e mantém acentos", () => {
    expect(normalizeEvidence("  7  VOTOS\nFavoráveis  "))
      .toBe("7 votos favoráveis");
  });

  it("não confunde trecho correto com documento ou página errados", () => {
    expect(matchesEvidence(result("ata-08.pdf", 2, "Aprovado por 7 votos favoráveis."), evidence))
      .toBe(true);
    expect(matchesEvidence(result("ata-09.pdf", 2, "7 votos favoráveis"), evidence)).toBe(false);
    expect(matchesEvidence(result("ata-08.pdf", 1, "7 votos favoráveis"), evidence)).toBe(false);
    expect(matchesEvidence(result("ata-08.pdf", 2, "8 votos favoráveis"), evidence)).toBe(false);
  });

  it("calcula Recall@5 e RR=1/3 quando primeira evidência aparece em terceiro lugar", () => {
    const hits = [
      result("ata-10.pdf", 1, "Outro assunto"),
      result("ata-08.pdf", 2, "Outro trecho da mesma página"),
      result("ata-08.pdf", 2, "7 votos favoráveis"),
    ];
    const metrics = evaluateQuestion(question, hits);
    expect(metrics.recallAtK).toBe(1);
    expect(metrics.reciprocalRankAtK).toBeCloseTo(1 / 3);
    expect(metrics.firstRelevantRank).toBe(3);
    expect(metrics.missing).toEqual([]);
  });

  it("aplica corte em k e devolve zero quando relevante está fora do top-k", () => {
    const hits = [
      result("ata-08.pdf", 1, "outro"),
      result("ata-08.pdf", 2, "7 votos favoráveis"),
    ];
    const metrics = evaluateQuestion(question, hits, 1);
    expect(metrics.hitsReturned).toBe(2);
    expect(metrics.firstRelevantRank).toBeNull();
    expect(metrics.recallAtK).toBe(0);
    expect(metrics.reciprocalRankAtK).toBe(0);
  });

  it("mede múltiplas evidências sem contar duplicatas de chunks como acertos extras", () => {
    const multiple: EvaluationQuestion = {
      id: "Q02", query: "Compare atas", relevant: [
        evidence,
        { documentFilename: "ata-09.pdf", pageNumber: 3, anchor: "10 de dezembro" },
      ],
    };
    const hits = [
      result("ata-08.pdf", 2, "7 votos favoráveis"),
      result("ata-08.pdf", 2, "Aprovado: 7 votos favoráveis"),
      result("ata-09.pdf", 1, "sem resposta"),
    ];
    const metrics = evaluateQuestion(multiple, hits, 5);
    expect(metrics.relevantCount).toBe(2);
    expect(metrics.retrievedRelevantCount).toBe(1);
    expect(metrics.recallAtK).toBe(0.5);
    expect(metrics.reciprocalRankAtK).toBe(1);
    expect(metrics.missing).toEqual([multiple.relevant[1]]);
  });

  it("calcula macro e micro recall separadamente e MRR@5", () => {
    const first = evaluateQuestion(question, [result("ata-08.pdf", 2, "7 votos favoráveis")]);
    const second: EvaluationQuestion = {
      id: "Q02", query: "Compare", relevant: [
        evidence, { documentFilename: "ata-09.pdf", pageNumber: 3, anchor: "10 dezembro" },
      ],
    };
    const partial = evaluateQuestion(second, [
      result("ata-10.pdf", 1, "outro"),
      result("ata-08.pdf", 2, "7 votos favoráveis"),
    ]);
    const totals = aggregateMetrics([first, partial]);
    expect(totals.macroRecallAtK).toBe(0.75);
    expect(totals.microRecallAtK).toBeCloseTo(2 / 3);
    expect(totals.mrrAtK).toBe(0.75);
    expect(totals.hitRateAtK).toBe(1);
  });

  it("rejeita input vazio, evidências duplicadas e k inválido", () => {
    expect(() => evaluateQuestion({ ...question, relevant: [] }, [])).toThrow("evidência");
    expect(() => evaluateQuestion({ ...question, relevant: [evidence, evidence] }, []))
      .toThrow("duplicadas");
    expect(() => evaluateQuestion(question, [], 0)).toThrow("k");
    expect(() => aggregateMetrics([])).toThrow("vazio");
  });
});
