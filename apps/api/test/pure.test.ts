/** API rules that need no database, chain or env: runs anywhere (`pnpm --filter @chequebook/api exec vitest run test/pure.test.ts`). */
import { describe, expect, it } from "vitest";
import { chequeSetComplete, rateLimited, sessionCurrent, staleTicks, startTimeAllowed, TICK_STALE_MS, windowStart } from "../src/common/rules.ts";
import { amountDisplay, clientIp, ser } from "../src/common/http.ts";

describe("startTimeAllowed (§7.3: now − 60 s … now + 30 days)", () => {
  const now = 1_800_000_000n;
  it("accepts the edges and rejects one second past them", () => {
    expect(startTimeAllowed(now - 60n, now)).toBe(true);
    expect(startTimeAllowed(now - 61n, now)).toBe(false);
    expect(startTimeAllowed(now + 30n * 86400n, now)).toBe(true);
    expect(startTimeAllowed(now + 30n * 86400n + 1n, now)).toBe(false);
  });
});

describe("chequeSetComplete", () => {
  it("needs exactly one cheque per index, in any order", () => {
    expect(chequeSetComplete([2, 0, 1], 3)).toBe(true);
    expect(chequeSetComplete([0, 1], 3)).toBe(false);
    expect(chequeSetComplete([0, 1, 1], 3)).toBe(false);
    expect(chequeSetComplete([1, 2, 3], 3)).toBe(false);
    expect(chequeSetComplete([0, 1, 2, 3], 3)).toBe(false);
  });
});

describe("sliding-window rate limit", () => {
  it("windows start on whole multiples", () => {
    expect(windowStart(95_000, 30)).toBe(90_000);
  });
  it("'1 per 30 s' refuses a second request just after a window boundary", () => {
    // first request at 89 s (window 60–90 s), second at 91 s (window 90–120 s): prev counts ~97%
    expect(rateLimited({ nowMs: 91_000, windowSec: 30, max: 1, count: 1, prev: 1 })).toBe(true);
    // a full window later the previous one no longer counts
    expect(rateLimited({ nowMs: 119_999, windowSec: 30, max: 1, count: 1, prev: 1 })).toBe(true);
    expect(rateLimited({ nowMs: 120_000, windowSec: 30, max: 1, count: 1, prev: 0 })).toBe(false);
  });
  it("allows up to max in a quiet window", () => {
    expect(rateLimited({ nowMs: 60_500, windowSec: 60, max: 60, count: 60, prev: 0 })).toBe(false);
    expect(rateLimited({ nowMs: 60_500, windowSec: 60, max: 60, count: 61, prev: 0 })).toBe(true);
  });
});

describe("staleTicks (/v1/health)", () => {
  const now = Date.parse("2026-12-08T03:00:00Z");
  it("lists ticks that never ran or haven't finished in 3 minutes", () => {
    expect(staleTicks([
      { job: "relay", lastFinishedAt: new Date(now - 60_000) },
      { job: "index", lastFinishedAt: new Date(now - TICK_STALE_MS - 1) },
      { job: "txtrack", lastFinishedAt: null },
      { job: "webhooks", lastFinishedAt: new Date(now - TICK_STALE_MS) },
    ], now)).toEqual(["index", "txtrack"]);
  });
});

describe("http helpers", () => {
  it("shows 6-dp tUSD8 with at least 2 decimals", () => {
    expect(amountDisplay(500_000n)).toBe("0.50");
    expect(amountDisplay(1_234_567n)).toBe("1.234567");
    expect(amountDisplay(0n)).toBe("0.00");
  });
  it("serialises bigints and lowercases addresses only", () => {
    expect(ser({ n: 5n, a: "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01", h: "0xABCD" })).toEqual({ n: "5", a: "0xabcdef0123456789abcdef0123456789abcdef01", h: "0xABCD" });
  });
  it("takes the first X-Forwarded-For hop as the client IP", () => {
    expect(clientIp({ headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" }, ip: "9.9.9.9" } as never)).toBe("1.2.3.4");
    expect(clientIp({ headers: {}, ip: "9.9.9.9" } as never)).toBe("9.9.9.9");
  });
});

describe("sessionCurrent (sign out everywhere)", () => {
  it("a token from the current epoch is valid; one from before a sign-out-everywhere isn't", () => {
    expect(sessionCurrent(0, 0)).toBe(true);
    expect(sessionCurrent(2, 2)).toBe(true);
    expect(sessionCurrent(1, 2)).toBe(false);
    expect(sessionCurrent(0, 1)).toBe(false);
  });
  it("tokens issued before epochs existed count as 0", () => {
    expect(sessionCurrent(undefined, 0)).toBe(true);
    expect(sessionCurrent(undefined, 1)).toBe(false);
  });
  it("a malformed epoch is never valid", () => {
    for (const bad of ["2", null, 1.5, NaN, {}]) expect(sessionCurrent(bad, 0)).toBe(false);
  });
});
