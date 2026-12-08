import type { ApiErrorBody, ApiErrorCode } from "@chequebook/shared";
import { noteServerDate } from "./server-clock.ts";

/**
 * Same-origin client. Everything goes through the /v1 rewrite (next.config.ts), so the
 * merchant's cb_session cookie is first-party. Never call countersign-api.vercel.app directly.
 */
export class ApiError extends Error {
  constructor(readonly code: ApiErrorCode | (string & {}), message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

type Init = { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal };

export async function api<T>(path: string, { method, body, signal }: Init = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/v1${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      credentials: "include",
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError("NETWORK", "network request failed", 0);
  }
  noteServerDate(res.headers.get("date"));
  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(err?.code ?? (res.status === 429 ? "RATE_LIMITED" : "INTERNAL"), err?.message ?? res.statusText, res.status);
  }
  return json as T;
}

function safeJson(t: string): unknown {
  try { return JSON.parse(t); } catch { return null; }
}

export const isApiError = (e: unknown, ...codes: string[]): e is ApiError =>
  e instanceof ApiError && (codes.length === 0 || codes.includes(e.code));
