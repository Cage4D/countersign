import { describe, expect, it } from "vitest";
import { cashierState, STALE_AFTER_MS, type Health } from "../lib/tick-health.ts";

const NOW = Date.parse("2026-12-08T03:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const health = (runs: Record<string, string | null>): Health => ({
  status: "ok", lagBlocks: "0", staleTicks: [],
  ticks: Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, { lastFinishedAt: v, ok: true, processed: 0 }])),
});

describe("cashierState", () => {
  it("is unknown until health and the clock are known", () => {
    expect(cashierState(undefined, NOW)).toEqual({ state: "unknown" });
    expect(cashierState(health({ relay: ago(0), txtrack: ago(0), index: ago(0) }), 0)).toEqual({ state: "unknown" });
  });
  it("is running while every cashing tick ran within 3 minutes, and reports the newest run", () => {
    const s = cashierState(health({ relay: ago(60_000), txtrack: ago(30_000), index: ago(STALE_AFTER_MS - 1), webhooks: ago(3_600_000) }), NOW);
    expect(s).toEqual({ state: "running", lastRun: new Date(NOW - 30_000) });
  });
  it("is stalled since the most overdue cashing tick once any is over 3 minutes old (webhooks don't count)", () => {
    const s = cashierState(health({ relay: ago(10 * 60_000), txtrack: ago(20 * 60_000), index: ago(30_000) }), NOW);
    expect(s).toEqual({ state: "stalled", since: new Date(NOW - 20 * 60_000) });
  });
  it("is stalled with no time when a cashing tick has never run", () => {
    expect(cashierState(health({ relay: ago(0), index: ago(0) }), NOW)).toEqual({ state: "stalled", since: null });
    expect(cashierState(health({ relay: null, txtrack: ago(0), index: ago(0) }), NOW)).toEqual({ state: "stalled", since: null });
  });
});
