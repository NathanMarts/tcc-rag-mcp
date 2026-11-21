import { setTimeout as nodeSleep } from "node:timers/promises";
import {
  V0_EMBEDDING_MODEL,
  type EmbeddingProvider,
  type EmbeddingVector,
} from "./embedding-provider.js";

const ENDPOINT = "https://api.openai.com/v1/embeddings";
const MAX_BATCH_ITEMS = 100;

type Fetcher = typeof fetch;
type Sleeper = (milliseconds: number) => Promise<void>;

export interface OpenAIEmbeddingProviderOptions {
  apiKey?: string;
  fetcher?: Fetcher;
  sleep?: Sleeper;
  maxAttempts?: number;
  timeoutMs?: number;
  maxRetryDelayMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

/**
 * HTTP adapter for ADR-006. Does not depend on NestJS or a database.
 * Native fetch is replaceable in tests, so no paid API calls are required.
 */
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly model = V0_EMBEDDING_MODEL;
  private readonly apiKey: string;
  private readonly fetcher: Fetcher;
  private readonly sleep: Sleeper;
  private readonly maxAttempts: number;
  private readonly timeoutMs: number;
  private readonly maxRetryDelayMs: number;

  constructor(options: OpenAIEmbeddingProviderOptions = {}) {
    const apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
    if (!apiKey?.trim()) throw new Error("OPENAI_API_KEY não configurada.");
    this.apiKey = apiKey;
    this.fetcher = options.fetcher ?? fetch;
    this.sleep = options.sleep ?? (async (ms) => { await nodeSleep(ms); });
    this.maxAttempts = options.maxAttempts ?? 3;
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
    if (!Number.isSafeInteger(this.maxAttempts) || this.maxAttempts < 1 || this.maxAttempts > 5
      || !Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1
      || !Number.isSafeInteger(this.maxRetryDelayMs) || this.maxRetryDelayMs < 0) {
      throw new Error("Parâmetros de retry/timeout inválidos.");
    }
  }

  async embedDocuments(texts: readonly string[]): Promise<readonly EmbeddingVector[]> {
    if (texts.length < 1 || texts.length > MAX_BATCH_ITEMS || texts.some((t) => typeof t !== "string" || !t.trim())) {
      throw new Error(`O lote precisa conter entre 1 e ${MAX_BATCH_ITEMS} textos não vazios.`);
    }
    return this.request(texts);
  }

  async embedQuery(text: string): Promise<EmbeddingVector> {
    const vectors = await this.embedDocuments([text]);
    return vectors[0];
  }

  private async request(texts: readonly string[]): Promise<readonly EmbeddingVector[]> {
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      let response: Response;
      try {
        response = await this.fetcher(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: this.model.modelName,
            input: [...texts],
            dimensions: this.model.dimensions,
            encoding_format: "float",
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch {
        // Do not retry an unknown network error here: the caller/queue may retry.
        // Never include the API key or request body in error messages.
        throw new Error("Não foi possível conectar ao serviço de embeddings da OpenAI.");
      }

      if (response.ok) {
        const payload: unknown = await response.json();
        return this.decode(payload, texts.length);
      }

      const payload: unknown = await response.json().catch(() => null);
      const errorInfo = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
      const errorCode = errorInfo && typeof errorInfo.code === "string" ? errorInfo.code : null;
      const permanent = errorCode === "insufficient_quota" || errorCode === "billing_hard_limit_reached";
      const retryable = !permanent && (response.status === 429 || response.status === 408
        || (response.status >= 500 && response.status <= 599));
      const description = `OpenAI embeddings: HTTP ${response.status}${errorCode ? ` (${errorCode})` : ""}.`;

      if (!retryable || attempt === this.maxAttempts) throw new Error(description);
      const hint = retryAfterMs(response.headers.get("retry-after"));
      const fallback = 250 * (2 ** (attempt - 1)) + Math.floor(Math.random() * 100);
      const wait = hint ?? fallback;
      // Never violate a long Retry-After just to keep the worker moving.
      if (wait > this.maxRetryDelayMs) throw new Error(`${description} Retry-After excede o limite de espera.`);
      await this.sleep(wait);
    }
    throw new Error("Tentativas de embedding esgotadas.");
  }

  private decode(payload: unknown, expectedCount: number): readonly EmbeddingVector[] {
    if (!isRecord(payload) || payload.model !== this.model.modelName
      || !Array.isArray(payload.data) || payload.data.length !== expectedCount) {
      throw new Error("Resposta de embeddings inválida: modelo ou quantidade inesperada.");
    }

    const ordered: (number[] | undefined)[] = Array.from({ length: expectedCount });
    for (const item of payload.data) {
      if (!isRecord(item) || !Number.isSafeInteger(item.index)
        || typeof item.index !== "number" || item.index < 0 || item.index >= expectedCount
        || ordered[item.index] !== undefined || !Array.isArray(item.embedding)
        || item.embedding.length !== this.model.dimensions
        || !item.embedding.every((v: unknown) => typeof v === "number" && Number.isFinite(v))) {
        throw new Error("Resposta de embeddings inválida: índice ou vetor inesperado.");
      }
      ordered[item.index] = item.embedding as number[];
    }
    if (ordered.some((value) => value === undefined)) {
      throw new Error("Resposta de embeddings incompleta.");
    }
    return ordered as number[][];
  }
}
