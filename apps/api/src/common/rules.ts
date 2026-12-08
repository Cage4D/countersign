/**
 * The API's request rules as pure functions: no database, no chain, no env. The controllers and guards call these,
 * and test/pure.test.ts covers them without Postgres or anvil.
 */

/** §7.3: a book's start must be within [now − 60 s, now + 30 days] (seconds). */
export const START_TIME_PAST_SEC = 60n;
export const START_TIME_FUTURE_SEC = 30n * 86400n;
export function startTimeAllowed(start: bigint, nowSec: bigint): boolean {
  return start >= nowSec - START_TIME_PAST_SEC && start <= nowSec + START_TIME_FUTURE_SEC;
}

/** §7.3: exactly one cheque for each i in 0..count−1, in any order. */
export function chequeSetComplete(indexes: readonly number[], count: number): boolean {
  const is = [...indexes].sort((x, y) => x - y);
  return is.length === count && is.every((x, k) => x === k);
}

/**
 * Sliding-window rate limit: counts live in fixed windows, and a request is judged on
 * `prev × (share of the previous window still inside the last windowSec) + current`.
 * A plain fixed window would let "1 per 30 s" admit two requests seconds apart across a boundary.
 */
export function windowStart(nowMs: number, windowSec: number): number {
  const w = windowSec * 1000;
  return nowMs - (nowMs % w);
}
export function rateLimited(a: { nowMs: number; windowSec: number; max: number; count: number; prev: number }): boolean {
  const w = a.windowSec * 1000;
  const overlap = 1 - (a.nowMs - windowStart(a.nowMs, a.windowSec)) / w;
  return a.prev * overlap + a.count > a.max;
}

/** /v1/health: a tick that hasn't finished in 3 minutes (they run every 60 s) is stale. */
export const TICK_STALE_MS = 180_000;
export function staleTicks(jobs: readonly { job: string; lastFinishedAt: Date | null }[], nowMs: number): string[] {
  return jobs.filter(j => !j.lastFinishedAt || nowMs - j.lastFinishedAt.getTime() > TICK_STALE_MS).map(j => j.job);
}

/**
 * Sign out everywhere: a session is still valid if it was issued at (or after) the admin's current epoch. Tokens from
 * before epochs existed carry none and count as 0, so they keep working until that admin's first sign-out-everywhere.
 */
export function sessionCurrent(tokenEpoch: unknown, currentEpoch: number): boolean {
  const ep = tokenEpoch === undefined ? 0 : tokenEpoch;
  return typeof ep === "number" && Number.isInteger(ep) && ep >= currentEpoch;
}
