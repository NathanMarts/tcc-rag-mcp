import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Document as CorpusDocument } from "@/lib/api";

type PhaseStatus = "complete" | "active" | "queued" | "idle" | "failed";

interface Phase {
  label: string;
  detail: string;
  status: PhaseStatus;
  percentage?: number;
}

function phase(status: string | undefined): PhaseStatus {
  if (status === "READY") return "complete";
  if (status === "FAILED") return "failed";
  if (status === "PROCESSING") return "active";
  if (status === "QUEUED") return "queued";
  return "idle";
}

function progressPhases(doc: CorpusDocument): Phase[] {
  const extraction = doc.extraction;
  const processing = doc.processing;
  const stored = processing?.embeddingsStored ?? 0;
  const expected = processing?.embeddingsExpected ?? 0;
  const extractionStatus = phase(extraction?.status);
  const chunkingStatus = phase(processing?.status);

  const queueState = processing?.queueState;
  const embeddingStatus: PhaseStatus =
    doc.indexed ? "complete"
      : queueState === "failed" ? "failed"
      : queueState === "active" ? "active"
      : ["waiting", "waiting-children", "delayed", "prioritized"].includes(queueState ?? "") ? "queued"
      : "idle";

  const info = (status: PhaseStatus, readyInfo: string): string => {
    if (status === "complete") return readyInfo;
    if (status === "failed") return "Falha";
    if (status === "active") return "Em execução";
    if (status === "queued") return "Na fila";
    return "Aguardando";
  };
  const embedInfo = expected > 0
    ? `${stored} / ${expected} embeddings`
    : info(embeddingStatus, "Concluídos");

  return [
    { label: "Extração", status: extractionStatus,
      detail: info(extractionStatus, `${extraction?.pageCount ?? 0} pág.`) },
    { label: "Chunking", status: chunkingStatus,
      detail: info(chunkingStatus, `${processing?.chunkCount ?? 0} chunks`) },
    { label: "Embeddings", status: embeddingStatus, detail: embedInfo,
      percentage: expected > 0 && stored > 0 && stored < expected
        ? (stored / expected) * 100 : undefined },
  ];
}

export function PipelineTimeline({ doc }: { doc: CorpusDocument }) {
  const steps = progressPhases(doc);
  return <ol className="grid min-w-0 grid-cols-3 gap-0" aria-label="Etapas do pipeline documental">
    {steps.map((step, index) => {
      const completed = step.status === "complete";
      const active = step.status === "active" || step.status === "queued";
      const failed = step.status === "failed";
      return <li key={step.label} className="relative min-w-0 px-1 text-center">
        {index > 0 && <span aria-hidden="true" className={cn(
          "absolute right-1/2 top-[13px] h-[2px] w-full",
          steps[index - 1].status === "complete" ? "bg-[#ff5a1f]" : "bg-[#adb5c0]",
        )} />}
        <span className={cn(
          "relative z-10 mx-auto flex size-7 items-center justify-center rounded-full border-2",
          completed && "border-[#ff5a1f] bg-[#ff5a1f] text-white",
          active && "border-[#ff5a1f] bg-[#f5f6f9] text-[#ff5a1f]",
          failed && "border-red-600 bg-red-100 text-red-700",
          !completed && !active && !failed && "border-[#a8b0bd] bg-[#e9ecf1] text-[#7b8492]",
        )}>
          {completed ? <Check className="size-4" strokeWidth={3} /> :
            failed ? <CircleAlert className="size-4" strokeWidth={2.5} /> :
              step.percentage !== undefined
                ? <span className="flex size-5 items-center justify-center rounded-full" style={{
                  background: `conic-gradient(#ff5a1f ${step.percentage}%, #a8b0bd ${step.percentage}% 100%)`,
                }}><span className="size-3 rounded-full bg-[#f5f6f9]" /></span>
                : step.status === "active" ? <LoaderCircle className="size-4 animate-spin" />
                  : <span className="size-1.5 rounded-full bg-[#a8b0bd]" />}
        </span>
        <span className="mt-2 block text-[11px] font-bold leading-tight text-[#222730]">{step.label}</span>
        <span className="mt-0.5 block truncate text-[10px] leading-tight text-[#59626d]" title={step.detail}>
          {step.detail}
        </span>
      </li>;
    })}
  </ol>;
}
