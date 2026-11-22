/**
 * Reproducible retrieval-only metrics. A gold item is a manually annotated,
 * verifiable evidence span (document + page + short exact excerpt).
 * A top-k hit is relevant only when its cited page contains that excerpt.
 *
 * This deliberately does NOT grade the agent's generated answer.
 */
export interface EvidenceLabel {
  documentFilename: string;
  pageNumber: number;
  anchor: string;
}

export interface RetrievalResult {
  document: { originalFilename: string };
  sources: readonly { pageNumber: number; excerpt: string }[];
}

export interface EvaluationQuestion {
  id: string;
  query: string;
  relevant: EvidenceLabel[];
}

export interface QuestionMetrics {
  id: string;
  recallAtK: number;
  reciprocalRankAtK: number;
  firstRelevantRank: number | null;
  relevantCount: number;
  retrievedRelevantCount: number;
  hitsReturned: number;
  missing: EvidenceLabel[];
}

export interface AggregateMetrics {
  k: number;
  questions: number;
  relevantEvidence: number;
  retrievedEvidence: number;
  macroRecallAtK: number;
  microRecallAtK: number;
  mrrAtK: number;
  hitRateAtK: number;
}

export function normalizeEvidence(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
}

export function matchesEvidence(hit: RetrievalResult, gold: EvidenceLabel): boolean {
  return hit.document.originalFilename === gold.documentFilename
    && hit.sources.some((source) =>
      source.pageNumber === gold.pageNumber
      && normalizeEvidence(source.excerpt).includes(normalizeEvidence(gold.anchor)),
    );
}

export function evaluateQuestion(
  question: EvaluationQuestion,
  results: readonly RetrievalResult[],
  k = 5,
): QuestionMetrics {
  if (!Number.isSafeInteger(k) || k < 1) throw new Error("k precisa ser inteiro positivo.");
  if (!question.id.trim() || !question.query.trim() || question.relevant.length === 0) {
    throw new Error("Pergunta avaliada exige ID, consulta e ao menos uma evidência de referência.");
  }
  const goldKeys = question.relevant.map((r) =>
    JSON.stringify([r.documentFilename, r.pageNumber, normalizeEvidence(r.anchor)]));
  if (new Set(goldKeys).size !== goldKeys.length) {
    throw new Error(`Evidências duplicadas na pergunta ${question.id}.`);
  }
  const topK = results.slice(0, k);
  const found = question.relevant.filter((label) => topK.some((hit) => matchesEvidence(hit, label)));
  const firstIndex = topK.findIndex((hit) => question.relevant.some((label) =>
    matchesEvidence(hit, label)));
  return {
    id: question.id,
    recallAtK: found.length / question.relevant.length,
    reciprocalRankAtK: firstIndex < 0 ? 0 : 1 / (firstIndex + 1),
    firstRelevantRank: firstIndex < 0 ? null : firstIndex + 1,
    relevantCount: question.relevant.length,
    retrievedRelevantCount: found.length,
    hitsReturned: results.length,
    missing: question.relevant.filter((label) => !found.includes(label)),
  };
}

export function aggregateMetrics(
  metrics: readonly QuestionMetrics[],
  k = 5,
): AggregateMetrics {
  if (metrics.length === 0) throw new Error("Não é possível agregar conjunto vazio.");
  const sum = (get: (row: QuestionMetrics) => number) =>
    metrics.reduce((acc, row) => acc + get(row), 0);
  const relevantEvidence = sum((row) => row.relevantCount);
  const retrievedEvidence = sum((row) => row.retrievedRelevantCount);
  return {
    k,
    questions: metrics.length,
    relevantEvidence,
    retrievedEvidence,
    macroRecallAtK: sum((row) => row.recallAtK) / metrics.length,
    microRecallAtK: retrievedEvidence / relevantEvidence,
    mrrAtK: sum((row) => row.reciprocalRankAtK) / metrics.length,
    hitRateAtK: sum((row) => Number(row.firstRelevantRank !== null)) / metrics.length,
  };
}
