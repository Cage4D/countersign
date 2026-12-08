import type { DrillResponse } from "@chequebook/shared";

/**
 * What /demo knows only in memory: the drill's answer, and which route notice was already there when the judge path
 * began (so an old notice doesn't count as step 5). Kept per book in sessionStorage, so a reload or a wait-and-retry
 * after "Too many requests" doesn't lose the steps already done, and the result card still appears.
 * Presenter mode is kept for the tab too. Nothing here is secret: it's all public chain data.
 */
export type DemoSession = {
  /** txHash of the route notice present when the demo opened; null when there was none. */
  baseline?: string | null;
  drill?: DrillResponse;
};

type Store = Pick<Storage, "getItem" | "setItem">;
const bookKey = (bookId: string) => `cb-demo:book:${bookId}`;
const PRESENTER_KEY = "cb-demo:presenter";

/** The browser's sessionStorage, or null where there is none (server render, storage blocked). */
export function sessionStore(): Store | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}

export function loadDemo(store: Store | null, bookId: string): DemoSession {
  if (!store) return {};
  try {
    const v = JSON.parse(store.getItem(bookKey(bookId)) ?? "{}") as unknown;
    if (!v || typeof v !== "object") return {};
    const o = v as Record<string, unknown>;
    const out: DemoSession = {};
    if (o.baseline === null || typeof o.baseline === "string") out.baseline = o.baseline;
    if (isDrillResponse(o.drill)) out.drill = o.drill;
    return out;
  } catch { return {}; }
}

/** Merges `patch` into the book's saved session. Storage failures (quota, privacy mode) are ignored. */
export function saveDemo(store: Store | null, bookId: string, patch: DemoSession): void {
  if (!store) return;
  try { store.setItem(bookKey(bookId), JSON.stringify({ ...loadDemo(store, bookId), ...patch })); } catch { /* best effort */ }
}

export function loadPresenter(store: Store | null): boolean {
  try { return store?.getItem(PRESENTER_KEY) === "1"; } catch { return false; }
}

export function savePresenter(store: Store | null, on: boolean): void {
  try { store?.setItem(PRESENTER_KEY, on ? "1" : "0"); } catch { /* best effort */ }
}

function isDrillResponse(v: unknown): v is DrillResponse {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.payoutUnchanged === "boolean" && Array.isArray(o.results);
}
