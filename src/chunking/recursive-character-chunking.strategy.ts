/**
 * Recursive character chunking with exact provenance in the original Page.content.
 * All offsets use JS UTF-16 code units and half-open ranges [start, end).
 *
 * V0 uses CHARACTER units only. No trimming, newline insertion or normalization:
 * every code unit in a chunk must map to a source Page.
 */
export interface SourcePage {
  id: string;
  number: number;
  content: string;
}

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
  unit: "CHARACTER";
}

export interface ChunkSpanDraft {
  pageId: string;
  pageNumber: number;
  pageStartOffset: number;
  pageEndOffset: number;
  chunkStartOffset: number;
  chunkEndOffset: number;
}

export interface ChunkDraft {
  chunkIndex: number;
  content: string;
  spans: ChunkSpanDraft[];
}

export interface ChunkingStrategy {
  readonly name: string;
  readonly version: string;
  split(pages: readonly SourcePage[], options: ChunkingOptions): ChunkDraft[];
}

const SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "];

function isHighSurrogate(c: number): boolean {
  return c >= 0xd800 && c <= 0xdbff;
}
function isLowSurrogate(c: number): boolean {
  return c >= 0xdc00 && c <= 0xdfff;
}
function splitsSurrogate(text: string, offset: number): boolean {
  return offset > 0 && offset < text.length
    && isHighSurrogate(text.charCodeAt(offset - 1))
    && isLowSurrogate(text.charCodeAt(offset));
}
function avoidSplit(text: string, offset: number, direction: "forward" | "backward"): number {
  if (!splitsSurrogate(text, offset)) return offset;
  return direction === "backward" ? offset - 1 : offset + 1;
}

/**
 * Prefer the last separator ending within the window, but never produce a tiny
 * chunk solely because a separator appears at the start.
 * Search separators in priority order: paragraphs, lines, sentences, words.
 */
function findEnd(text: string, start: number, limit: number): number {
  const minimum = start + Math.floor((limit - start) / 2);
  for (const separator of SEPARATORS) {
    let last = -1;
    let from = minimum;
    while (from < limit) {
      const index = text.indexOf(separator, from);
      if (index < 0 || index + separator.length > limit) break;
      const candidate = index + separator.length;
      if (candidate > start && !splitsSurrogate(text, candidate)) last = candidate;
      from = index + 1;
    }
    if (last > start) return last;
  }
  return avoidSplit(text, limit, "backward");
}

export class RecursiveCharacterChunkingStrategy implements ChunkingStrategy {
  readonly name = "recursive-character";
  readonly version = "1";

  split(pages: readonly SourcePage[], options: ChunkingOptions): ChunkDraft[] {
    const { chunkSize, chunkOverlap } = options;
    if (options.unit !== "CHARACTER"
      || !Number.isSafeInteger(chunkSize) || chunkSize < 2
      || !Number.isSafeInteger(chunkOverlap) || chunkOverlap < 0
      || chunkOverlap >= chunkSize) {
      throw new Error("Parâmetros inválidos: CHARACTER, chunkSize >= 2 e 0 <= overlap < chunkSize.");
    }

    const sorted = [...pages].sort((a, b) => a.number - b.number);
    const numbers = new Set<number>();
    const ids = new Set<string>();
    for (const page of sorted) {
      if (!Number.isSafeInteger(page.number) || page.number < 1
        || numbers.has(page.number) || !page.id || ids.has(page.id)) {
        throw new Error("Páginas devem ter identificadores únicos e números positivos distintos.");
      }
      numbers.add(page.number);
      ids.add(page.id);
    }
    // Deliberately no synthetic separator: every character is traceable.
    const ranges: Array<{ page: SourcePage; start: number; end: number }> = [];
    let length = 0;
    for (const page of sorted) {
      ranges.push({ page, start: length, end: length + page.content.length });
      length += page.content.length;
    }
    const text = sorted.map((p) => p.content).join("");
    if (!text.length) return [];

    const chunks: ChunkDraft[] = [];
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + chunkSize, text.length);
      if (end < text.length) {
        end = findEnd(text, start, end);
        if (end <= start) {
          // Edge case: a 2-code-unit Unicode symbol near the boundary.
          end = avoidSplit(text, Math.min(start + chunkSize, text.length), "forward");
        }
      }
      const content = text.slice(start, end);
      const spans: ChunkSpanDraft[] = [];
      for (const range of ranges) {
        const from = Math.max(range.start, start);
        const to = Math.min(range.end, end);
        if (to > from) {
          spans.push({
            pageId: range.page.id,
            pageNumber: range.page.number,
            pageStartOffset: from - range.start,
            pageEndOffset: to - range.start,
            chunkStartOffset: from - start,
            chunkEndOffset: to - start,
          });
        }
      }
      if (spans.length === 0 || spans.map(s => s.chunkEndOffset - s.chunkStartOffset).reduce((a,b) => a+b,0) !== content.length) {
        throw new Error("Falha de rastreabilidade: chunk não corresponde às páginas.");
      }
      chunks.push({ chunkIndex: chunks.length, content, spans });
      if (end === text.length) break;

      // Move forward even when the preferred break produces a short chunk.
      let nextStart = Math.max(start + 1, end - chunkOverlap);
      nextStart = avoidSplit(text, nextStart, "forward");
      if (nextStart >= end) nextStart = end; // no overlap for very short chunks
      start = nextStart;
    }
    return chunks;
  }
}
