import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CorpusSearchController } from "../../src/search/corpus-search.controller.js";

function fixture() {
  const search = vi.fn().mockResolvedValue({
    query: "Quando foi a reunião?", searchedDocuments: 2, results: [],
  });
  return { controller: new CorpusSearchController({ search } as never), search };
}

describe("CorpusSearchController — opt-in e contrato sem UUID", () => {
  beforeEach(() => vi.stubEnv("SEMANTIC_SEARCH_ENABLED", "true"));
  afterEach(() => vi.unstubAllEnvs());

  it("encaminha apenas texto e limite ao serviço", async () => {
    const { controller, search } = fixture();
    await controller.search({ query: "Quando foi a reunião?", limit: 3 });
    expect(search).toHaveBeenCalledWith("Quando foi a reunião?", 3);
    expect(search).toHaveBeenCalledOnce();
  });

  it("aceita omitir o limite", async () => {
    const { controller, search } = fixture();
    await controller.search({ query: "Pergunta simples" });
    expect(search).toHaveBeenCalledWith("Pergunta simples", undefined);
  });

  it("não chama o provedor quando a flag estiver desligada", () => {
    vi.stubEnv("SEMANTIC_SEARCH_ENABLED", "false");
    const { controller, search } = fixture();
    expect(() => controller.search({ query: "consulta" })).toThrow("desabilitada");
    expect(search).not.toHaveBeenCalled();
  });

  it("rejeita consultas vazias ou limites incorretos", () => {
    const { controller, search } = fixture();
    expect(() => controller.search({})).toThrow("query");
    expect(() => controller.search({ query: " " })).toThrow("query");
    expect(() => controller.search({ query: 42 })).toThrow("query");
    for (const limit of [0, 21, "3", 2.2]) {
      expect(() => controller.search({ query: "texto", limit })).toThrow("limite");
    }
    expect(search).not.toHaveBeenCalled();
  });
});
