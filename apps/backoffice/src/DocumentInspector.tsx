import { useEffect, useState } from "react";
import { ArrowLeft, FileSearch, Layers3, LoaderCircle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, type DocumentDetails, type ExtractionVersion, type ExtractedPage,
  type InspectChunk, type Paginated } from "@/lib/api";

type Tab = "pages" | "chunks" | "versions";
const tabs: { id: Tab; label: string }[] = [
  { id: "pages", label: "Páginas extraídas" },
  { id: "chunks", label: "Chunks e fontes" },
  { id: "versions", label: "Versões e metadados" },
];
const dateTime = (value: string | null) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value))
  : "—";

function Pager({ page, total, pageSize, onChange }: {
  page: number; total: number; pageSize: number; onChange: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
    <span>{total} registro(s) · página {page} de {pageCount}</span>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</Button>
      <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>Próxima</Button>
    </div>
  </div>;
}

function Status({ value }: { value: string }) {
  return <Badge variant={value === "READY" ? "default" : value === "FAILED" ? "destructive" : "secondary"}>
    {value}
  </Badge>;
}

function ExtractionOptions({ extractions, value, onChange }: {
  extractions: ExtractionVersion[];
  value: string;
  onChange: (next: string) => void;
}) {
  return <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-muted-foreground">
    Extração selecionada
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className="h-10 max-w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring">
      {extractions.map((item) => <option key={item.id} value={item.id}>
        {dateTime(item.createdAt)} · {item.status} · {item.id.slice(0, 8)}
      </option>)}
    </select>
  </label>;
}

export function DocumentInspector({ documentId, onBack }: {
  documentId: string;
  onBack: () => void;
}) {
  const [details, setDetails] = useState<DocumentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pages");
  const [extractionId, setExtractionId] = useState("");
  const [processingId, setProcessingId] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [chunkNumber, setChunkNumber] = useState(1);
  const [pages, setPages] = useState<Paginated<ExtractedPage> | null>(null);
  const [chunks, setChunks] = useState<Paginated<InspectChunk> | null>(null);
  const [listLoading, setListLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const next = await api<DocumentDetails>(`/backoffice/api/documents/${documentId}`);
        if (cancelled) return;
        setDetails(next);
        setExtractionId(next.extractions[0]?.id ?? "");
        setProcessingId(next.extractions[0]?.processings[0]?.id ?? "");
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [documentId]);

  const extraction = details?.extractions.find((item) => item.id === extractionId);
  const processing = extraction?.processings.find((item) => item.id === processingId);

  useEffect(() => {
    if (tab === "versions" || (!extractionId && tab === "pages") || (!processingId && tab === "chunks")) return;
    let cancelled = false;
    setListLoading(true);
    setError(null);
    const url = tab === "pages"
      ? `/backoffice/api/documents/${documentId}/pages?extractionRunId=${extractionId}&page=${pageNumber}`
      : `/backoffice/api/documents/${documentId}/chunks?processingRunId=${processingId}&page=${chunkNumber}`;
    void (async () => {
      try {
        if (tab === "pages") {
          const result = await api<Paginated<ExtractedPage>>(url);
          if (!cancelled) setPages(result);
        } else {
          const result = await api<Paginated<InspectChunk>>(url);
          if (!cancelled) setChunks(result);
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tab, documentId, extractionId, processingId, pageNumber, chunkNumber]);

  function chooseExtraction(next: string) {
    setExtractionId(next);
    setProcessingId(details?.extractions.find((item) => item.id === next)?.processings[0]?.id ?? "");
    setPageNumber(1);
    setChunkNumber(1);
    setPages(null);
    setChunks(null);
  }

  return <div className="document-inspector space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <Button variant="ghost" size="sm" className="-ml-3 mb-4" onClick={onBack}>
          <ArrowLeft /> Voltar ao acervo
        </Button>
        <p className="text-[10px] font-extrabold uppercase tracking-[.20em] text-primary">Inspeção documental · TCC</p>
        <h1 className="mt-2 break-all text-2xl font-bold tracking-tight sm:text-3xl">
          {details?.filename ?? "Detalhes do documento"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Conteúdo extraído, fragmentos rastreáveis e histórico das versões indexadas.
        </p>
      </div>
      <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
        <FileSearch className="size-4 text-primary" /> Somente leitura · sem custo OpenAI
      </div>
    </div>

    {loading && <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" /> Consultando versões no PostgreSQL...
    </CardContent></Card>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {!loading && details && <>
      <Card><CardContent className="grid gap-4 p-5 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div><p className="text-muted-foreground">Registrado em</p><p className="mt-1 font-medium">{dateTime(details.createdAt)}</p></div>
        <div><p className="text-muted-foreground">Extrações (histórico exibido)</p><p className="mt-1 font-medium">{details.extractions.length}{details.truncatedExtractionHistory ? "+" : ""}</p></div>
        <div><p className="text-muted-foreground">Publicação</p><p className="mt-1 font-medium">{details.activeProcessingRunId ? "Versão ativa no MCP" : "Não publicado"}</p></div>
        <div><p className="text-muted-foreground">Modelo de embeddings</p><p className="mt-1 font-medium">{details.embeddingModel.modelName} · {details.embeddingModel.dimensions}D</p></div>
        <div className="sm:col-span-2 lg:col-span-4"><p className="text-muted-foreground">SHA-256 do PDF</p><p className="mt-1 break-all font-mono text-[11px]">{details.sha256}</p></div>
        {details.sourceUrl && <div className="sm:col-span-2 lg:col-span-4">
          <a href={details.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">Abrir fonte pública</a>
        </div>}
      </CardContent></Card>

      <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Inspeção documental">
        {tabs.map((item) => <Button key={item.id} role="tab" aria-selected={tab === item.id}
          variant={tab === item.id ? "default" : "ghost"} size="sm"
          onClick={() => setTab(item.id)}>{item.label}</Button>)}
      </div>

      {tab !== "versions" && <div className="flex flex-wrap items-end gap-3">
        {details.extractions.length > 0 && <ExtractionOptions extractions={details.extractions}
          value={extractionId} onChange={chooseExtraction} />}
        {tab === "chunks" && extraction && <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-muted-foreground">
          Versão de chunking
          <select value={processingId} onChange={(event) => { setProcessingId(event.target.value); setChunkNumber(1); setChunks(null); }}
            className="h-10 max-w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring">
            {extraction.processings.map((item) => <option key={item.id} value={item.id}>
              {dateTime(item.createdAt)} · {item.status} · {item.id.slice(0, 8)}
            </option>)}
          </select>
        </label>}
      </div>}

      {tab === "pages" && (extractionId ? <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Páginas extraídas</h2>
          {listLoading && <RefreshCw className="size-4 animate-spin text-muted-foreground" />}
        </div>
        {pages && <>
          <Pager page={pageNumber} total={pages.total} pageSize={pages.pageSize} onChange={setPageNumber} />
          <div className="grid gap-3">{pages.items.map((item) => <Card key={item.id}><CardContent className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Página {item.number}</h3>
              <Badge variant={item.content.trim() ? "secondary" : "warning"}>{item.content.trim() ? `${item.content.length} caracteres` : "Sem camada textual"}</Badge>
            </div>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-4 font-mono text-xs leading-relaxed text-foreground">{item.content || "Nenhum texto foi extraído desta página."}</pre>
          </CardContent></Card>)}</div>
          <Pager page={pageNumber} total={pages.total} pageSize={pages.pageSize} onChange={setPageNumber} />
        </>}
      </> : <p className="text-sm text-muted-foreground">Nenhuma extração encontrada.</p>)}

      {tab === "chunks" && (processing ? <>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Chunks da versão selecionada</h2>
          {listLoading && <RefreshCw className="size-4 animate-spin text-muted-foreground" />}
        </div>
        {chunks && <>
          <Pager page={chunkNumber} total={chunks.total} pageSize={chunks.pageSize} onChange={setChunkNumber} />
          <div className="grid gap-3">{chunks.items.map((item) => <Card key={item.id}><CardContent className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Chunk #{item.chunkIndex}</h3>
              <Badge variant={item.indexed ? "default" : "warning"}>{item.indexed ? "Embedding armazenado" : "Sem embedding"}</Badge>
            </div>
            <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-4 font-mono text-xs leading-relaxed">{item.content}</pre>
            <p className="mt-4 text-xs font-semibold text-muted-foreground">Origem rastreável · offsets UTF-16</p>
            <div className="mt-2 flex flex-wrap gap-2">{item.sources.map((source) =>
              <span key={source.spanIndex} className="rounded-lg border border-border bg-secondary px-3 py-2 font-mono text-[11px]">
                Página {source.pageNumber}: [{source.pageStartOffset}, {source.pageEndOffset}) · trecho [{source.chunkStartOffset}, {source.chunkEndOffset})
              </span>)}</div>
          </CardContent></Card>)}</div>
          <Pager page={chunkNumber} total={chunks.total} pageSize={chunks.pageSize} onChange={setChunkNumber} />
        </>}
      </> : <p className="text-sm text-muted-foreground">Nenhuma versão de chunking encontrada para a extração selecionada.</p>)}

      {tab === "versions" && <div className="grid gap-3">
        {details.extractions.length === 0 && <p className="text-sm text-muted-foreground">Documento ainda sem extrações.</p>}
        {details.extractions.map((item) => <Card key={item.id}><CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-semibold">Extração · {dateTime(item.createdAt)}</h3>
              <p className="mt-1 font-mono text-[11px] text-muted-foreground">{item.id}</p></div>
            <Status value={item.status} />
          </div>
          <p className="text-xs text-muted-foreground">{item.extractorName} v{item.extractorVersion} · {item.pageCount} páginas · finalizada {dateTime(item.finishedAt)}</p>
          {item.error && <p className="text-xs text-red-300">{item.error}</p>}
          <div className="space-y-2">
            {item.processings.map((run) => <div key={run.id} className="rounded-lg border border-border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs">{run.id}</p>
                <div className="flex gap-2">
                  {run.id === details.activeProcessingRunId && <Badge variant="default">Ativa no MCP</Badge>}
                  <Status value={run.status} />
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {run.chunkingStrategy} v{run.strategyVersion} · {run.chunkSize} {run.chunkUnit.toLowerCase()} · overlap {run.chunkOverlap}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {run.chunkCount} chunks · {run.embeddingsStored}/{run.chunkCount} embeddings · {dateTime(run.createdAt)}
              </p>
              {run.error && <p className="mt-2 text-xs text-red-300">{run.error}</p>}
            </div>)}
            {item.truncatedProcessingHistory && <p className="text-xs text-muted-foreground">Exibindo somente as dez versões mais recentes desta extração.</p>}
          </div>
        </CardContent></Card>)}
        {details.truncatedExtractionHistory && <p className="text-xs text-muted-foreground">Exibindo somente as dez extrações mais recentes.</p>}
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Layers3 className="size-4" />
          As versões são históricas e não são alteradas por esta tela.
        </div>
      </div>}
    </>}
  </div>;
}
