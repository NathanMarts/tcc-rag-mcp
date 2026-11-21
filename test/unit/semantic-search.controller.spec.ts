import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SemanticSearchController } from "../../src/search/semantic-search.controller.js";

const runId = "94ec058b-0737-4f0e-a57d-f930c6211135";

function fixture() {
  const search = vi.fn().mockResolvedValue([{ chunkId: "chunk-1", score: 0.9 }]);
  const controller = new SemanticSearchController({ search } as never);
  return { controller, search };
}

describe("SemanticSearchController", () => {
  beforeEach(() => vi.stubEnv("SEMANTIC_SEARCH_ENABLED", "true"));
  afterEach(() => vi.unstubAllEnvs());

  it("repassa pergunta e limite ao serviço sem alterar resultados", async () => {
    const { controller, search } = fixture();
    expect(await controller.search(runId, { query: "Como me inscrevo?", limit: 3 }))
      .toEqual([{ chunkId: "chunk-1", score: 0.9 }]);
    expect(search).toHaveBeenCalledWith(runId, "Como me inscrevo?", 3);
  });

  it("adota o limite padrão quando não informado", async () => {
    const { controller, search } = fixture();
    await controller.search(runId, { query: "inscrição" });
    expect(search).toHaveBeenCalledWith(runId, "inscrição", undefined);
  });

  it("não consulta o provedor quando a busca paga está desabilitada", async () => {
    vi.stubEnv("SEMANTIC_SEARCH_ENABLED", "false");
    const { controller, search } = fixture();
    await expect(controller.search(runId, { query: "inscrição" }))
      .rejects.toThrow("desabilitada");
    expect(search).not.toHaveBeenCalled();
  });

  it("rejeita payloads vazios, não textuais e limites não inteiros", async () => {
    const { controller, search } = fixture();
    await expect(controller.search(runId, {})).rejects.toThrow("query");
    await expect(controller.search(runId, { query: "   " })).rejects.toThrow("query");
    await expect(controller.search(runId, { query: 123 })).rejects.toThrow("query");
    await expect(controller.search(runId, { query: "texto", limit: "3" }))
      .rejects.toThrow("limite");
    await expect(controller.search(runId, { query: "texto", limit: 2.5 }))
      .rejects.toThrow("limite");
    expect(search).not.toHaveBeenCalled();
  });
});
