/**
 * Ranking is kept separate from corpus publication checks and source verification.
 * Another retrieval approach can implement this contract without changing MCP
 * tools or the way page citations are reconstructed.
 *
 * V0 still selects fully indexed, active processing runs before ranking.
 */
export interface CorpusRankingInput {
  query: string;
  limit: number;
  modelId: string;
  processingRunIds: readonly string[];
}

export interface CorpusRankedChunk {
  chunkId: string;
  processingRunId: string;
  chunkIndex: number;
  content: string;
  score: number;
}

export interface CorpusRanker {
  rank(input: CorpusRankingInput): Promise<CorpusRankedChunk[]>;
}

export const CORPUS_RANKER = Symbol("CORPUS_RANKER");
