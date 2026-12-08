/** Server components only. */
const API_ORIGIN = process.env.API_ORIGIN ?? "https://countersign-api.vercel.app";

/**
 * Server-side read of a public API route, used to render the first paint with data.
 * Best effort: any failure (or > 2.5 s) returns null and the client fetches as usual.
 * `revalidate` (s) lets a first paint reuse a recent answer; the client refetches on mount anyway, so keep it short.
 */
export async function serverGet<T>(path: string, revalidate?: number): Promise<T | null> {
  try {
    const cache = revalidate ? { next: { revalidate } } : { cache: "no-store" as const };
    const r = await fetch(`${API_ORIGIN}/v1${path}`, { ...cache, signal: AbortSignal.timeout(2500) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
