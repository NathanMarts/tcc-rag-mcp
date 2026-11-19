import { describe, expect, it } from "vitest";
import { RecursiveCharacterChunkingStrategy, type SourcePage } from "../../src/chunking/recursive-character-chunking.strategy.js";

const strategy = new RecursiveCharacterChunkingStrategy();

function reconstruct(chunk: {content:string;spans:Array<{pageId:string;pageStartOffset:number;pageEndOffset:number;chunkStartOffset:number;chunkEndOffset:number}>}, pages:SourcePage[]) {
  const byId = new Map(pages.map(page => [page.id, page.content]));
  return chunk.spans.map(span => {
    const source = byId.get(span.pageId)!;
    const part = source.slice(span.pageStartOffset, span.pageEndOffset);
    expect(part).toBe(chunk.content.slice(span.chunkStartOffset, span.chunkEndOffset));
    return part;
  }).join("");
}

describe("RecursiveCharacterChunkingStrategy", () => {
  it("retorna vazio quando não há texto", () => {
    expect(strategy.split([], { chunkSize: 10, chunkOverlap: 2, unit: "CHARACTER" })).toEqual([]);
    expect(strategy.split([{id:"a",number:1,content:""}], {chunkSize:10,chunkOverlap:2,unit:"CHARACTER"})).toEqual([]);
  });

  it("preserva referências exatas quando um chunk atravessa páginas", () => {
    const pages = [
      { id: "p2", number: 2, content: "mundo!" },
      { id: "p1", number: 1, content: "Olá " },
    ];
    const chunks = strategy.split(pages, { chunkSize: 20, chunkOverlap: 0, unit: "CHARACTER" });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe("Olá mundo!");
    expect(chunks[0].spans.map(s => s.pageNumber)).toEqual([1,2]);
    expect(chunks[0].spans.map(s => [s.pageStartOffset,s.pageEndOffset,s.chunkStartOffset,s.chunkEndOffset]))
      .toEqual([[0,4,0,4],[0,6,4,10]]);
    expect(reconstruct(chunks[0], pages)).toBe(chunks[0].content);
  });

  it("mantém overlap e todos os caracteres recuperáveis em textos longos", () => {
    const pages = [
      { id:"a",number:1,content:"Um parágrafo. Outro parágrafo. " },
      { id:"b",number:2,content:"Mais um parágrafo longo, até acabar." },
    ];
    const text = pages.map(p=>p.content).join("");
    const chunks = strategy.split(pages, {chunkSize:22,chunkOverlap:5,unit:"CHARACTER"});
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(22);
      expect(reconstruct(chunk,pages)).toBe(chunk.content);
      expect(chunk.content.length).toBeGreaterThan(0);
    }
    // Build a source-coverage mask from provenance spans, not substring searches.
    const covered = new Set<string>();
    for(const chunk of chunks)for(const span of chunk.spans)
      for(let i=span.pageStartOffset;i<span.pageEndOffset;i++)covered.add(span.pageId+":"+i);
    for(const page of pages)for(let i=0;i<page.content.length;i++)
      expect(covered.has(page.id+":"+i)).toBe(true);
    expect(text.length).toBeGreaterThan(22);
  });

  it("mantém unidades UTF-16 de emojis intactas nos limites", () => {
    const pages = [{id:"u",number:1,content:"ab😀cd😀ef"}];
    const chunks = strategy.split(pages,{chunkSize:3,chunkOverlap:1,unit:"CHARACTER"});
    for(const chunk of chunks) {
      expect(reconstruct(chunk,pages)).toBe(chunk.content);
      expect(chunk.content).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
      expect(chunk.content).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u);
    }
  });

  it("não admite tamanho, overlap ou páginas inválidos", () => {
    const pages = [{id:"a",number:1,content:"abc"}];
    for(const config of [
      {chunkSize:1,chunkOverlap:0,unit:"CHARACTER"},
      {chunkSize:3,chunkOverlap:3,unit:"CHARACTER"},
      {chunkSize:3,chunkOverlap:-1,unit:"CHARACTER"},
      {chunkSize:3.5,chunkOverlap:0,unit:"CHARACTER"},
      {chunkSize:3,chunkOverlap:0,unit:"TOKEN"},
    ]) expect(() => strategy.split(pages,config as never)).toThrow();
    expect(()=>strategy.split([...pages,{...pages,content:"xyz"}],{chunkSize:4,chunkOverlap:0,unit:"CHARACTER"})).toThrow();
  });
});
