import { isApiError } from "./api.ts";

/**
 * The API allows 60 requests a minute per IP (RATE_LIMIT_PER_MIN). A page that keeps polling at full speed after a
 * 429 only digs the hole deeper, and on /demo a second tab (the merchant console) shares the same budget.
 * After a RATE_LIMITED answer, wait at least RATE_LIMIT_BACKOFF_MS (or 4× the usual interval) before the next poll.
 * Use it inline, `refetchInterval: q => pollAfter(15_000, q.state.error)`, so React Query keeps its type narrowing.
 */
export const RATE_LIMIT_BACKOFF_MS = 20_000;

export function pollAfter(ms: number, error: unknown): number {
  return isApiError(error, "RATE_LIMITED") ? Math.max(ms * 4, RATE_LIMIT_BACKOFF_MS) : ms;
}


/**
 * How often /demo's API reads poll, in ms. Together they must leave room under 60/min for the merchant console in a
 * second tab (docs/DEMO.md step 5) and the one-off calls (faucet, write, drill, cancel): see test/poll.test.ts.
 * The presenter nudge and the drill have their own rate-limit buckets and don't count here.
 */
export const POLL_MS = {
  liveBook: 4_000,      // a book with cheques still moving (spec §5.2)
  settledBook: 30_000,
  demoMerchant: 8_000,  // Northwind's site: webhooks land on a tick or a nudge
  merchantPublic: 15_000,
  plan: 15_000,
  health: 30_000,
} as const;
