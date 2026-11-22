export type PipelineState = "FAILED" | "INDEXED" | "EMBEDDING" | "CHUNKING" | "EXTRACTING" | "QUEUED" | "AWAITING";
export interface Extraction {
  id: string;
  status: string;
  pageCount: number;
  error: string | null;
}
export interface Processing {
  id: string;
  status: string;
  chunkCount: number;
  embeddingsStored: number;
  embeddingsExpected: number;
  queueState: string;
  error: string | null;
}
export interface Document {
  id: string;
  filename: string;
  sha256: string;
  createdAt: string;
  sizeBytes: string;
  activeProcessingRunId: string | null;
  published: boolean;
  indexed: boolean;
  state: PipelineState;
  extraction: Extraction | null;
  processing: Processing | null;
}
export interface Overview {
  generatedAt: string;
  capabilities: {
    automaticUpload: boolean;
    canPublish: boolean;
    automaticPublication: boolean;
  };
  total: number;
  indexed: number;
  published: number;
  pending: number;
  awaiting: number;
  processing: number;
  failed: number;
  documents: Document[];
}

export async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  if (!response.ok) {
    let message = `Erro HTTP ${response.status}`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "message" in body) {
        const serverMessage = (body as { message: unknown }).message;
        if (typeof serverMessage === "string") message = serverMessage;
        else if (Array.isArray(serverMessage)) message = serverMessage.join("; ");
      }
    } catch { /* Keep fallback error. */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}
