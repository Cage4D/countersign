import { describe, expect, it } from "vitest";
import { ApiError } from "../lib/api.ts";
import { POLL_MS, pollAfter, RATE_LIMIT_BACKOFF_MS } from "../lib/poll.ts";

const API_LIMIT_PER_MIN = 60; // RATE_LIMIT_PER_MIN's default (packages/jobs/src/env.ts)
const perMin = (ms: number) => 60_000 / ms;

describe("pollAfter", () => {
  it("keeps the usual interval while things are fine, or after errors that aren't a 429", () => {
    expect(pollAfter(4_000, null)).toBe(4_000);
    expect(pollAfter(4_000, new ApiError("INTERNAL", "boom", 500))).toBe(4_000);
    expect(pollAfter(4_000, new ApiError("NETWORK", "offline", 0))).toBe(4_000);
  });
  it("waits at least 20 s after a 429, or 4x the interval when that's longer", () => {
    expect(pollAfter(4_000, new ApiError("RATE_LIMITED", "rate limit: 60 per 60s", 429))).toBe(RATE_LIMIT_BACKOFF_MS);
    expect(pollAfter(15_000, new ApiError("RATE_LIMITED", "rate limit: 60 per 60s", 429))).toBe(60_000);
  });
});

describe("/demo's polling budget", () => {
  // Everything /demo polls from the API while a book is live: the book, Northwind's site, the payer's route notice,
  // and the cashier status. The merchant console in the next tab and one-off calls need the rest of the 60/min.
  const demoLive = perMin(POLL_MS.liveBook) + perMin(POLL_MS.demoMerchant) + perMin(POLL_MS.merchantPublic) + perMin(POLL_MS.health);
  it("uses at most half the API's per-IP limit", () => {
    expect(demoLive).toBeLessThanOrEqual(API_LIMIT_PER_MIN / 2);
  });
  it("leaves room for the merchant console's payout page next to it", () => {
    const console = perMin(15_000) /* me */ + perMin(POLL_MS.health);
    expect(demoLive + console + 10 /* faucet, write, drill, cancel, sign-in */).toBeLessThan(API_LIMIT_PER_MIN);
  });
});
