import { describe, expect, it, vi } from "vitest";
import { OpenAIEmbeddingProvider } from "../../src/embeddings/openai-embedding.provider.js";
import { EmbeddingService } from "../../src/embeddings/embedding.service.js";

const vector = (value: number) => Array.from({ length: 1536 }, () => value);

function success(values: number[], order?: number[]): Response {
  const indices = order ?? values.map((_, index) => index);
  return new Response(JSON.stringify({
    object: "list",
    model: "text-embedding-3-small",
    data: indices.map((index) => ({
      object: "embedding", index, embedding: vector(values[index]),
    })),
  }), { status: 200, headers: { "content-type": "application/json" } });
}

function failure(status: number, code?: string, retryAfter?: string): Response {
  return new Response(JSON.stringify({ error: { code } }), {
    status,
    headers: retryAfter ? { "retry-after": retryAfter } : {},
  });
}

describe("OpenAIEmbeddingProvider — HTTP simulado", () => {
  it("faz POST /v1/embeddings com Bearer, float e 1536 dimensões", async () => {
    const http = vi.fn().mockResolvedValue(success([0.25]));
    const provider = new OpenAIEmbeddingProvider({ apiKey: "fake-test-key", fetcher: http });
    const service = new EmbeddingService(provider);
    expect(await service.embedQuery("O que diz o edital?")).toEqual(vector(0.25));
    expect(http).toHaveBeenCalledTimes(1);
    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/embeddings");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual(expect.objectContaining({
      Authorization: "Bearer fake-test-key",
      "Content-Type": "application/json",
    }));
    expect(JSON.parse(init.body as string)).toEqual({
      model: "text-embedding-3-small",
      input: ["O que diz o edital?"],
      dimensions: 1536,
      encoding_format: "float",
    });
  });

  it("preserva a ordem de entrada pelo índice retornado pela API", async () => {
    const http = vi.fn().mockResolvedValue(success([0.1, 0.2], [1, 0]));
    const provider = new OpenAIEmbeddingProvider({ apiKey: "fake", fetcher: http });
    expect(await provider.embedDocuments(["texto A", "texto B"])).toEqual([
      vector(0.1), vector(0.2),
    ]);
  });

  it("respeita Retry-After HTTP 429 e tenta novamente", async () => {
    const http = vi.fn()
      .mockResolvedValueOnce(failure(429, "rate_limit_exceeded", "2"))
      .mockResolvedValueOnce(success([0.3]));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const provider = new OpenAIEmbeddingProvider({
      apiKey: "fake", fetcher: http, sleep, maxAttempts: 2,
    });
    expect(await provider.embedQuery("consulta")).toEqual(vector(0.3));
    expect(sleep).toHaveBeenCalledOnce();
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it("usa backoff limitado em falha HTTP 503 sem Retry-After", async () => {
    const http = vi.fn()
      .mockResolvedValueOnce(failure(503))
      .mockResolvedValueOnce(success([0.3]));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const provider = new OpenAIEmbeddingProvider({
      apiKey: "fake", fetcher: http, sleep,
    });
    await provider.embedQuery("consulta");
    const wait = sleep.mock.calls[0][0] as number;
    expect(wait).toBeGreaterThanOrEqual(250);
    expect(wait).toBeLessThan(350);
  });

  it("não repete 401 nem erros de cota insuficiente", async () => {
    for (const response of [
      failure(401, "invalid_api_key"),
      failure(429, "insufficient_quota"),
    ]) {
      const http = vi.fn().mockResolvedValue(response);
      const sleep = vi.fn().mockResolvedValue(undefined);
      const provider = new OpenAIEmbeddingProvider({
        apiKey: "fake", fetcher: http, sleep,
      });
      await expect(provider.embedQuery("consulta")).rejects.toThrow("HTTP");
      expect(http).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    }
  });

  it("recusa Retry-After maior que o limite, sem tentar cedo demais", async () => {
    const http = vi.fn().mockResolvedValue(failure(429, "rate_limit_exceeded", "100"));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const provider = new OpenAIEmbeddingProvider({
      apiKey: "fake", fetcher: http, sleep, maxRetryDelayMs: 30000,
    });
    await expect(provider.embedQuery("consulta")).rejects.toThrow("Retry-After");
    expect(http).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("rejeita índices duplicados, dimensão incorreta e modelo inesperado", async () => {
    const malformed = [
      new Response(JSON.stringify({
        model: "text-embedding-3-small",
        data: [{ index: 0, embedding: vector(1) }, { index: 0, embedding: vector(2) }],
      }), { status: 200 }),
      new Response(JSON.stringify({
        model: "text-embedding-3-small",
        data: [{ index: 0, embedding: [0.1, 0.2] }],
      }), { status: 200 }),
      new Response(JSON.stringify({
        model: "text-embedding-3-large",
        data: [{ index: 0, embedding: vector(1) }],
      }), { status: 200 }),
    ];
    for (const response of malformed) {
      const http = vi.fn().mockResolvedValue(response);
      const provider = new OpenAIEmbeddingProvider({ apiKey: "fake", fetcher: http });
      const input = response === malformed[0] ? ["A", "B"] : ["A"];
      await expect(provider.embedDocuments(input)).rejects.toThrow("inválid");
      expect(http).toHaveBeenCalledTimes(1);
    }
  });

  it("não envia entradas vazias ou lote acima do limite", async () => {
    const http = vi.fn();
    const provider = new OpenAIEmbeddingProvider({ apiKey: "fake", fetcher: http });
    await expect(provider.embedDocuments([])).rejects.toThrow("lote");
    await expect(provider.embedDocuments(["   "])).rejects.toThrow("lote");
    await expect(provider.embedDocuments(Array.from({ length: 101 }, () => "chunk")))
      .rejects.toThrow("lote");
    expect(http).not.toHaveBeenCalled();
  });

  it("exige chave no construtor e valida configurações de retry", () => {
    expect(() => new OpenAIEmbeddingProvider({ apiKey: "" })).toThrow("OPENAI_API_KEY");
    expect(() => new OpenAIEmbeddingProvider({ apiKey: "fake", maxAttempts: 0 }))
      .toThrow("Parâmetros");
  });
});
