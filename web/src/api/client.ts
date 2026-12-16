import type {
  AnalyzeRequest,
  AnalyzeResult,
  ApiError,
  DraftRequest,
  DraftResponse,
  ExplainRequest,
  ExplainResponse,
  ExtractedBatch,
  ParseReplyRequest,
  ParseReplyResponse,
} from "./types";
import { mockAnalyze, mockDraft, mockExplain, mockExtract, mockParseReply } from "./mock";

const DEFAULT_TIMEOUT_MS = 30_000;
// Extraction reads whole photos, PDFs and voice notes with a multimodal model. The backend allows
// 60 s per model call plus one retry, so the browser must wait longer than the default.
export const EXTRACT_TIMEOUT_MS = 120_000;

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function shouldUseMocks(): boolean {
  const flag = import.meta.env.VITE_USE_MOCKS;
  if (flag === undefined || flag === "") return true;
  return flag !== "false";
}

export function getApiBase(): string {
  // Production builds must be told where the API lives (VITE_API_BASE, e.g. the Render URL);
  // otherwise they call the same origin. Local `npm run dev` defaults to the backend on :8000.
  return import.meta.env.VITE_API_BASE || (import.meta.env.DEV ? "http://localhost:8000" : "");
}

/**
 * Wake a sleeping backend (Render's free tier idles after ~15 minutes and takes up to a minute to
 * start) as soon as the app opens, so the owner's first real request does not hit a cold start.
 */
export function warmUpBackend(): void {
  if (shouldUseMocks()) return;
  void fetch(`${getApiBase()}/api/health/engine`).catch(() => undefined);
}

async function fetchJson<T>(
  path: string,
  init: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getApiBase()}${path}`, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      let parsed: ApiError | null = null;
      try {
        parsed = (await res.json()) as ApiError;
      } catch {
        parsed = null;
      }
      if (parsed?.error) {
        throw new ApiClientError(
          parsed.error.code,
          parsed.error.message,
          res.status,
          parsed.error.details,
        );
      }
      throw new ApiClientError(
        "http_error",
        `Request failed with status ${res.status}`,
        res.status,
      );
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiClientError(
        "timeout",
        `Request timed out after ${Math.round(timeoutMs / 1000)} seconds`,
        408,
      );
    }
    throw new ApiClientError(
      "network_error",
      err instanceof Error ? err.message : "Network error",
      0,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function extract(
  files: File[],
  pastedText?: string,
  hintLanguages?: string[],
): Promise<ExtractedBatch> {
  if (shouldUseMocks()) {
    return mockExtract(files, pastedText, hintLanguages);
  }
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  if (pastedText) form.append("pasted_text", pastedText);
  if (hintLanguages?.length) {
    for (const lang of hintLanguages) {
      form.append("hint_languages", lang);
    }
  }
  return fetchJson<ExtractedBatch>(
    "/api/extract",
    { method: "POST", body: form },
    EXTRACT_TIMEOUT_MS,
  );
}

export async function analyze(req: AnalyzeRequest): Promise<AnalyzeResult> {
  if (shouldUseMocks()) {
    return mockAnalyze(req);
  }
  return fetchJson<AnalyzeResult>("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
}

export async function parseReply(req: ParseReplyRequest): Promise<ParseReplyResponse> {
  if (shouldUseMocks()) {
    return mockParseReply(req);
  }
  return fetchJson<ParseReplyResponse>("/api/parse-reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
}

export async function draft(req: DraftRequest): Promise<DraftResponse> {
  if (shouldUseMocks()) {
    return mockDraft(req);
  }
  return fetchJson<DraftResponse>("/api/draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
}

export async function explain(req: ExplainRequest): Promise<ExplainResponse> {
  if (shouldUseMocks()) {
    return mockExplain(req);
  }
  return fetchJson<ExplainResponse>("/api/explain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
}
