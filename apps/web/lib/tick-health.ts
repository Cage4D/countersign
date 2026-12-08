"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { POLL_MS, pollAfter } from "./poll.ts";

/** The part of GET /v1/health the frontend reads. */
export type Health = {
  status: "ok" | "degraded";
  lagBlocks: string;
  ticks: Record<string, { lastFinishedAt: string | null; ok: boolean | null; processed: number | null }>;
  staleTicks: string[];
};

/** The ticks a cheque needs to go from due to Cashed: relay sends tryCash, txtrack confirms it, index records it. */
export const CASHING_TICKS = ["relay", "txtrack", "index"] as const;
/** The ticks run every minute; three missed runs means they've stopped, not that one was slow. */
export const STALE_AFTER_MS = 3 * 60_000;

export type CashierState =
  | { state: "unknown" }
  | { state: "running"; lastRun: Date }
  /** `since`: the last run of the most overdue cashing tick (null: it has never run). */
  | { state: "stalled"; since: Date | null };

/** Whether the cashier is running, from /v1/health, on the given clock (the API's: lib/server-clock.ts). */
export function cashierState(h: Health | undefined, now: number): CashierState {
  if (!h || !now) return { state: "unknown" };
  const runs = CASHING_TICKS.map(j => {
    const at = h.ticks[j]?.lastFinishedAt;
    return at ? new Date(at) : null;
  });
  if (runs.some(r => r === null)) return { state: "stalled", since: null };
  const oldest = runs.reduce((a, b) => (b!.getTime() < a!.getTime() ? b : a))!;
  if (now - oldest.getTime() > STALE_AFTER_MS) return { state: "stalled", since: oldest };
  const newest = runs.reduce((a, b) => (b!.getTime() > a!.getTime() ? b : a))!;
  return { state: "running", lastRun: newest };
}

/** GET /v1/health every 30 s while `enabled` (it reads the chain and the DB, so only where it's shown). */
export function useHealth(enabled = true) {
  return useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/health"), enabled, refetchInterval: q => pollAfter(POLL_MS.health, q.state.error), staleTime: 15_000 });
}
