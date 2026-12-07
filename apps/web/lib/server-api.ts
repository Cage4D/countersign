/** Server components only. */
const API_ORIGIN = process.env.API_ORIGIN ?? "https://chequebook-api.vercel.app";

/**
 * Server-side read of a public API route, used to render the first paint with data.
 * Best effort: any failure (or > 2.5 s) returns null and the client fetches as usual.
 */
export async function serverGet<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${API_ORIGIN}/v1${path}`, { cache: "no-store", signal: AbortSignal.timeout(2500) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
