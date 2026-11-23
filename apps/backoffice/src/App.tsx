import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity, ArrowDownToLine, BookOpenCheck, CheckCircle2, CircleAlert, Clock3,
  Database, FileText, FolderOpen, Layers3, LoaderCircle, Plus, RefreshCw,
  Search, ServerCog, ShieldCheck, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PipelineTimeline } from "@/components/PipelineTimeline";
import { cn } from "@/lib/utils";
import { DocumentInspector } from "@/DocumentInspector";
import { api, type Document as CorpusDocument, type Overview } from "@/lib/api";

type Filter = "all" | "indexed" | "published" | "awaiting" | "processing" | "failed";
type Notice = { message: string; error?: boolean };
type DocumentAction = "process" | "publish" | "unpublish";
type PendingConfirmation =
  | { type: "upload"; file: File; duplicate: boolean; automatic: boolean }
  | { type: "document"; kind: DocumentAction; doc: CorpusDocument };
const filters: { id: Filter; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "indexed", label: "Indexados" },
  { id: "published", label: "Publicados" },
  { id: "awaiting", label: "Aguardando" },
  { id: "processing", label: "Processando" },
  { id: "failed", label: "Erros" },
];

function formatSize(value: string) {
  const size = Number(value);
  if (!Number.isFinite(size)) return "—";
  return size < 1_048_576 ? `${Math.round(size / 1_024)} KB` : `${(size / 1_048_576).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short", timeStyle: "short",
  }).format(new Date(value));
}

function stateBadge(doc: CorpusDocument) {
  if (doc.state === "FAILED") return <Badge className="border-[#eeb4b4] bg-[#fbe0e0] text-[#a32323]"><CircleAlert className="size-3" /> Erro</Badge>;
  if (doc.published) return <Badge className="border-[#a9dfb7] bg-[#d7f2df] text-[#246b40]"><CheckCircle2 className="size-3" /> Publicado</Badge>;
  if (doc.indexed) return <Badge className="border-[#b8c7dd] bg-[#e1eaf5] text-[#415571]"><CheckCircle2 className="size-3" /> Indexado</Badge>;
  if (doc.state === "EMBEDDING") return <Badge className="border-[#ffceaf] bg-[#ffe4d3] text-[#a94b19]"><LoaderCircle className="size-3 animate-spin" /> Embeddings</Badge>;
  if (doc.state === "CHUNKING") return <Badge className="border-[#ffceaf] bg-[#ffe4d3] text-[#a94b19]"><LoaderCircle className="size-3 animate-spin" /> Processando</Badge>;
  if (doc.state === "EXTRACTING") return <Badge className="border-[#ffceaf] bg-[#ffe4d3] text-[#a94b19]"><LoaderCircle className="size-3 animate-spin" /> Extraindo</Badge>;
  if (doc.state === "QUEUED") return <Badge className="border-[#f3c49e] bg-[#ffe7d5] text-[#a94b19]"><Clock3 className="size-3" /> Na fila</Badge>;
  return <Badge className="border-[#abb1bd] bg-[#dce0e7] text-[#343944]"><Clock3 className="size-3" /> Aguardando</Badge>;
}

function DocumentCard({ doc, canPublish, canProcess, busy, onAction, onInspect }: {
  doc: CorpusDocument;
  canPublish: boolean;
  canProcess: boolean;
  busy: boolean;
  onAction: (kind: DocumentAction, doc: CorpusDocument) => void;
  onInspect: (documentId: string) => void;
}) {
  const extraction = doc.extraction;
  const processing = doc.processing;
  const error = extraction?.error ?? processing?.error;
  return <Card className="silver-document overflow-hidden transition-colors">
    <CardContent className="p-4 sm:p-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] xl:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <img src="/backoffice/assets/pdf-document.png" alt="" className="size-12 shrink-0 object-contain sm:size-14" loading="lazy" />
          <div className="min-w-0 space-y-1.5">
            <h3 className="break-all text-sm font-bold leading-5 text-[#171a20]">
              <button type="button" className="text-left underline-offset-4 transition-colors hover:text-[#d64710] hover:underline"
                onClick={() => onInspect(doc.id)}>{doc.filename}</button>
            </h3>
            <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-[#525a67]">
              <span>{formatSize(doc.sizeBytes)}</span><span aria-hidden="true">·</span>
              <span>{formatDate(doc.createdAt)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stateBadge(doc)}
              <span className="text-[10px] text-[#59616d]">{doc.activeProcessingRunId ? "Versão ativa no MCP" : "Não publicado"}</span>
            </div>
          </div>
        </div>

        <div className="min-w-0 border-t border-[#c9ced7] pt-4 xl:border-t-0 xl:border-l xl:pl-5 xl:pt-0">
          <PipelineTimeline doc={doc} />
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:max-w-42 xl:justify-end">
          <Button size="sm" variant="outline" className="border-[#9fa6b1] bg-[#f5f6f8] text-[#191c22] hover:bg-white"
            onClick={() => onInspect(doc.id)}><FileText /> Detalhes</Button>
          {canProcess && !extraction && <Button size="sm" disabled={busy}
            onClick={() => onAction("process", doc)}>Iniciar processamento</Button>}
          {canPublish && doc.indexed && !doc.published && <Button size="sm" disabled={busy}
            onClick={() => onAction("publish", doc)}><BookOpenCheck /> Publicar</Button>}
          {canPublish && doc.published && <Button size="sm" variant="destructive" disabled={busy}
            onClick={() => onAction("unpublish", doc)}>Despublicar</Button>}
        </div>
      </div>
      {error && <Alert variant="destructive" className="mt-4"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="mt-3 flex items-center justify-end">
        <button type="button" title="Copiar ID do documento" className="font-mono text-[10px] text-[#59616d] transition-colors hover:text-[#d64710]"
          onClick={() => void navigator.clipboard.writeText(doc.id).catch(() => undefined)}>
          {doc.id.slice(0, 8)}… <span>Copiar ID</span>
        </button>
      </div>
    </CardContent>
  </Card>;
}

function Metric({ label, value, detail, icon: Icon }: {
  label: string; value: number | string; detail: string; icon: typeof FileText;
}) {
  return <Card className="silver-metric min-w-0">
    <CardContent className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#2b3039]">
        <span>{label}</span>
        <Icon className="size-5 text-[#3d444f]" strokeWidth={1.8} />
      </div>
      <strong className="mt-3 block text-2xl font-extrabold tracking-tight text-[#15181d] sm:text-3xl">{value}</strong>
      <span className="mt-1 block text-[11px] text-[#4d5662]">{detail}</span>
    </CardContent>
  </Card>;
}

export default function App() {
  const [data, setData] = useState<Overview | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current || document.hidden) return;
    inFlight.current = true;
    setLoading(true);
    try {
      setData(await api<Overview>("/backoffice/api/overview"));
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setLoading(false);
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 5_000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  function requestUpload(file: File | undefined) {
    if (!file || busy || pending) return;
    if (!file.name.toLowerCase().endsWith(".pdf") || file.size === 0 || file.size > 15 * 1_024 * 1_024) {
      setNotice({ message: "Selecione um PDF válido com até 15 MB.", error: true });
      return;
    }
    const duplicate = Boolean(data?.documents.some((doc) => doc.filename === file.name));
    const automatic = Boolean(data?.capabilities.automaticUpload);
    if (duplicate || automatic) {
      // One confirmation presents BOTH warnings when the file is a duplicate and auto-processing is enabled.
      setPending({ type: "upload", file, duplicate, automatic });
      return;
    }
    void performUpload(file, automatic);
  }

  async function performUpload(file: File, automatic: boolean) {
    setBusy(true);
    setNotice({ message: `Enviando ${file.name}...` });
    try {
      const form = new FormData();
      form.append("file", file);
      await api<unknown>("/documents", { method: "POST", body: form });
      setNotice({ message: automatic
        ? `Upload de ${file.name} concluído. Pipeline enfileirado.`
        : `Upload de ${file.name} concluído. Processamento automático desabilitado.` });
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  function requestDocumentAction(kind: DocumentAction, doc: CorpusDocument) {
    if (busy || pending) return;
    setPending({ type: "document", kind, doc });
  }

  async function performDocumentAction(kind: DocumentAction, doc: CorpusDocument) {
    setBusy(true);
    try {
      if (kind === "process") {
        await api<unknown>(`/documents/${doc.id}/auto-process`, { method: "POST" });
      } else if (kind === "publish" && doc.processing) {
        await api<unknown>(`/documents/${doc.id}/active-processing-run`, {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ processingRunId: doc.processing.id }),
        });
      } else if (kind === "unpublish") {
        await api<unknown>(`/documents/${doc.id}/active-processing-run`, { method: "DELETE" });
      }
      setNotice({ message: kind === "process" ? "Processamento enfileirado." :
        kind === "publish" ? "Documento publicado." : "Documento despublicado." });
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  function confirmPending() {
    if (!pending || busy) return;
    const next = pending;
    setPending(null);
    if (next.type === "upload") {
      void performUpload(next.file, next.automatic);
    } else {
      void performDocumentAction(next.kind, next.doc);
    }
  }

  const confirmation = pending?.type === "upload" ? {
    title: pending.duplicate ? "Enviar outro PDF com o mesmo nome?" : "Confirmar upload e processamento",
    description: [
      `Arquivo: ${pending.file.name}.`,
      pending.duplicate ? "Já existe um documento com esse nome. O envio criará uma cópia." : "",
      pending.automatic ? "O processamento automático será iniciado e a geração de embeddings consome créditos da API OpenAI." : "",
    ].filter(Boolean).join(" "),
    action: "Enviar PDF",
    destructive: false,
  } : pending?.type === "document" ? {
    title: pending.kind === "process" ? "Iniciar processamento?" :
      pending.kind === "publish" ? "Publicar documento no MCP?" : "Despublicar documento do MCP?",
    description: `Documento: ${pending.doc.filename}. ${pending.kind === "process"
      ? "Gerar embeddings pode consumir créditos da API OpenAI."
      : pending.kind === "publish"
        ? "Isso altera o conjunto pesquisável e pode afetar o benchmark sintético."
        : "Este documento deixará de aparecer nas buscas do MCP. Os chunks e embeddings serão mantidos."}`,
    action: pending.kind === "process" ? "Processar" : pending.kind === "publish" ? "Publicar" : "Despublicar",
    destructive: pending.kind === "unpublish",
  } : null;

  const documents = (data?.documents ?? []).filter((doc) => {
    if (!doc.filename.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))) return false;
    if (filter === "indexed") return doc.indexed;
    if (filter === "published") return Boolean(doc.activeProcessingRunId);
    if (filter === "awaiting") return doc.state === "AWAITING";
    if (filter === "processing") return ["QUEUED", "EXTRACTING", "CHUNKING", "EMBEDDING"].includes(doc.state);
    if (filter === "failed") return doc.state === "FAILED";
    return true;
  });

  return <div className="min-h-screen bg-halo lg:grid lg:grid-cols-[228px_minmax(0,1fr)]">
    <aside className="border-b border-border bg-[#111317]/95 px-5 py-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0 lg:px-4 lg:py-7">
      <div className="flex items-center gap-3 px-1 lg:px-3">
        <div className="flex size-10 items-center justify-center text-[#ff5a1f]"><Layers3 className="size-5" /></div>
        <div><div className="text-[17px] font-extrabold tracking-tight text-[#eff1f4]">RAG Lab</div>
          <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-[#b1b6c0]">Backoffice · UFRRJ</p></div>
      </div>
      <nav className="mt-7 hidden lg:block" aria-label="Navegação">
        <p className="px-3 pb-3 text-[10px] font-semibold uppercase tracking-[.18em] text-zinc-500">Espaço de trabalho</p>
        <a href="/backoffice/" aria-current="page" className="flex items-center gap-3 rounded-xl bg-[#ff5a1f] px-3 py-3 text-xs font-bold text-white">
          <Database className="size-4" /> Acervo de documentos</a>
      </nav>
      <div className="mt-auto hidden border-t border-border pt-5 lg:block">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200"><ShieldCheck className="size-4 text-primary" /> Ambiente local</div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Painel de desenvolvimento. Não exponha esta API à internet sem autenticação.</p>
      </div>
    </aside>
    <main className="mx-auto w-full max-w-[1440px] px-4 pb-20 pt-8 sm:px-8 lg:px-10 lg:pt-11">
      {selectedId ? <DocumentInspector documentId={selectedId} onBack={() => setSelectedId(null)} /> : <>
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div><p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-[#b6bdc8]">RAG LAB / BACKOFFICE · TCC UFRRJ</p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-.045em] text-foreground sm:text-4xl">Acervo de documentos</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">Gerencie PDFs e acompanhe cada etapa, da extração à indexação vetorial.</p></div>
        <div className="flex items-center gap-3">
          <span className="hidden text-[11px] text-muted-foreground sm:inline">
            {data ? `Atualizado às ${new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" }).format(new Date(data.generatedAt))}` : "Conectando..."}
          </span>
          <Button variant="outline" disabled={loading || busy} onClick={() => void refresh()}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} /> Atualizar</Button>
          <Button disabled={busy} onClick={() => fileRef.current?.click()}><Plus /> Novo documento</Button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5 xl:gap-4">
        <Metric label="Documentos" value={data?.total ?? "—"} detail="Registros cadastrados" icon={FolderOpen} />
        <Metric label="Indexados" value={data?.indexed ?? "—"} detail="Embeddings completos" icon={Database} />
        <Metric label="Publicados" value={data?.published ?? "—"} detail="No acervo MCP" icon={BookOpenCheck} />
        <Metric label="Aguardando" value={data?.awaiting ?? "—"} detail="Sem execução em andamento" icon={Clock3} />
        <Metric label="Processando" value={data?.processing ?? "—"} detail="Em fila ou execução" icon={Activity} />
      </div>

      <section className="silver-ingestion mt-8 rounded-2xl p-5 sm:p-6" aria-label="Ingestão de arquivos">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] lg:items-center">
          <div className="space-y-3">
            <h2 className="text-xl font-extrabold tracking-tight text-[#171a20]">Ingestão de arquivos</h2>
            <p className="max-w-sm text-sm leading-relaxed text-[#424a57]">
              Envie PDFs para extrair, processar e indexar no acervo RAG. Acompanhe cada etapa abaixo.
            </p>
            {data && <Badge className={cn("!rounded-lg !border-[#abb2bf] !bg-[#f0f2f5] !text-[#343a45]",
              data.capabilities.automaticUpload && "!border-[#e28c6a] !bg-[#fff1e9] !text-[#a83c14]")}>
              {data.capabilities.automaticUpload ? "Processamento automático com custo" : "Apenas upload · sem embeddings"}
            </Badge>}
          </div>
          <div role="button" tabIndex={0} aria-label="Escolher documento PDF"
            className={cn("silver-dropzone flex cursor-pointer flex-col items-center justify-between gap-4 rounded-xl border-2 border-dashed p-5 transition-colors sm:flex-row",
              dragging && "!border-[#ff5a1f] !bg-[#fff2eb]")}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); fileRef.current?.click(); } }}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); requestUpload(event.dataTransfer.files[0]); }}>
            <div className="flex min-w-0 items-center gap-3">
              <img src="/backoffice/assets/pdf-document.png" alt="" className="size-14 shrink-0 object-contain" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#191c22]">Arraste e solte seu PDF aqui</p>
                <p className="mt-1 text-xs text-[#58616e]">Ou selecione no computador · máximo 15 MB</p>
              </div>
            </div>
            <Button disabled={busy} variant="outline" type="button"
              className="shrink-0 border-[#a5acb8] bg-[#f4f5f7] text-[#171b22] hover:bg-white"
              onClick={(event) => { event.stopPropagation(); fileRef.current?.click(); }}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Upload />} Selecionar PDF
            </Button>
            <input ref={fileRef} type="file" accept=".pdf,application/pdf" className="hidden" aria-label="Arquivo PDF"
              onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; requestUpload(file); }} />
          </div>
        </div>
      </section>
      {notice && <Alert variant={notice.error ? "destructive" : "default"} className="mt-4 pr-12">
        <AlertDescription>{notice.message}</AlertDescription>
        <button type="button" aria-label="Fechar aviso" className="absolute right-3 top-3 rounded-md p-1 hover:bg-white/10"
          onClick={() => setNotice(null)}><X className="size-4" /></button>
      </Alert>}

      <section className="mt-11" aria-label="Documentos cadastrados">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><h2 className="text-lg font-bold tracking-tight">Documentos</h2>
            {data && <Badge variant="secondary">{data.total}</Badge>}</div>
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><RefreshCw className="size-3" /> Atualização a cada 5 s</span>
        </div>
        <div className="mt-5 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex w-full gap-2 overflow-x-auto lg:w-auto" role="group" aria-label="Filtrar documentos">
            {filters.map((item) => <Button key={item.id} size="sm" variant={filter === item.id ? "secondary" : "ghost"}
              className={cn("shrink-0 rounded-full border px-4 text-[11px] font-semibold",
                filter === item.id
                  ? "border-[#ff5a1f] bg-[#ff5a1f] text-white hover:bg-[#e44f16]"
                  : "border-[#c7cbd3] bg-[#dce0e7] text-[#23272e] hover:bg-white")}
              onClick={() => setFilter(item.id)}>{item.label}</Button>)}
          </div>
          <div className="relative w-full lg:w-72"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input aria-label="Buscar documentos" className="pl-9" placeholder="Buscar por nome..." value={search}
              onChange={(event) => setSearch(event.target.value)} /></div>
        </div>
        <div className="silver-document-board mt-5 grid gap-3 rounded-2xl p-3 sm:p-4">
          {!data ? <Card><CardContent className="flex items-center gap-3 p-8 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" /> Consultando PostgreSQL e filas...
          </CardContent></Card> :
            documents.length ? documents.map((doc) => <DocumentCard key={doc.id} doc={doc}
              canPublish={data.capabilities.canPublish}
              canProcess={data.capabilities.automaticUpload}
              busy={busy} onAction={requestDocumentAction}
              onInspect={setSelectedId} />) :
              <Card><CardContent className="flex flex-col items-center py-12 text-center text-muted-foreground">
                <ArrowDownToLine className="mb-3 size-6 opacity-60" />
                <p className="text-sm">Nenhum documento encontrado.</p>
                <p className="mt-1 text-xs">Experimente alterar a busca ou os filtros.</p>
              </CardContent></Card>}
        </div>
      </section>
      <footer className="mt-10 flex items-start gap-2 border-t border-border pt-6 text-[11px] leading-relaxed text-muted-foreground">
        <ServerCog className="mt-0.5 size-4 shrink-0" />
        Os valores vêm do banco e das filas, não de estimativas. Publicar um documento altera o acervo ativo do MCP.
      </footer>
      </>}
    </main>
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open && !busy) setPending(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
          <AlertDialogDescription>{confirmation?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={busy}
            className={cn(confirmation?.destructive && "border border-red-900/60 bg-red-950/70 text-red-100 hover:bg-red-900/60")}
            onClick={confirmPending}>
            {confirmation?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
