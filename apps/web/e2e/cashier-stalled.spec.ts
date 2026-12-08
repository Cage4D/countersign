import { expect, test, type Page } from "@playwright/test";

/**
 * Regression: with the cron ticks paused, a due cheque sat on "Due now" with nothing saying why. The book page now
 * says cashing is delayed when a cheque is due and the cashing ticks (/v1/health) haven't run for over 3 minutes.
 * Built from a real demo book with cheque 1 rewritten to be due now; times follow the API's clock (its Date header).
 */
const BOOK = "cmx4ovevj000c08l5edjqr9cs";

async function setUp(page: Page, opts: { tickAgeMs: number; due: boolean }) {
  const res = await page.request.get(`/v1/chequebooks/${BOOK}`);
  const real = await res.json();
  const now = Date.parse(res.headers()["date"] ?? new Date().toUTCString());
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const book = {
    ...real,
    cheques: real.cheques.slice(0, 3).map((c: any, i: number) => ({
      ...c, status: "UPCOMING", cashTx: null, cashTxUrl: null, cancelTx: null, cancelTxUrl: null,
      dueAt: iso((opts.due ? -30_000 : 600_000) + i * 120_000), expiresAt: iso((opts.due ? 270_000 : 900_000) + i * 120_000),
    })),
  };
  await page.route(`**/v1/chequebooks/${BOOK}`, r => r.fulfill({ json: book }));
  const at = iso(-opts.tickAgeMs);
  let healthCalls = 0;
  await page.route("**/v1/health", r => {
    healthCalls++;
    return r.fulfill({ json: { status: "ok", lagBlocks: "3", staleTicks: [], ticks: Object.fromEntries(["index", "relay", "txtrack", "webhooks"].map(j => [j, { lastFinishedAt: at, ok: true, processed: 0 }])) } });
  });
  await page.goto(`/book/${BOOK}`);
  await expect(page.getByText("1 is due", { exact: false }).or(page.getByText("CHEQUE 1 DUE IN"))).toBeVisible();
  return { calls: () => healthCalls, tickTime: new Date(now - opts.tickAgeMs) };
}

test("a due cheque with the cashier stopped says cashing is delayed", async ({ page }) => {
  const { tickTime } = await setUp(page, { tickAgeMs: 12 * 60_000, due: true });
  const banner = page.locator(".cb-notice", { hasText: "Cashing is delayed" });
  await expect(banner).toBeVisible();
  const hm = await page.evaluate(t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }, tickTime.getTime());
  await expect(banner).toContainText(`hasn't run since ${hm}`);
  await expect(banner).toContainText("Your cheques are safe and will cash when it resumes, within their window.");
});

test("a due cheque with the cashier running shows no delay notice", async ({ page }) => {
  await setUp(page, { tickAgeMs: 40_000, due: true });
  await page.waitForTimeout(1500);
  await expect(page.getByText("Cashing is delayed")).toHaveCount(0);
});

test("nothing due: health isn't polled and there's no notice", async ({ page }) => {
  const h = await setUp(page, { tickAgeMs: 60 * 60_000, due: false });
  await page.waitForTimeout(1500);
  await expect(page.getByText("Cashing is delayed")).toHaveCount(0);
  expect(h.calls()).toBe(0);
});

test("the home page says whether the cashier is running", async ({ page }) => {
  await page.route("**/v1/health", r => r.fulfill({ json: { status: "degraded", lagBlocks: "3", staleTicks: ["relay"], ticks: { index: { lastFinishedAt: "2026-01-01T00:00:00Z" }, relay: { lastFinishedAt: "2026-01-01T00:00:00Z" }, txtrack: { lastFinishedAt: "2026-01-01T00:00:00Z" } } } }));
  await page.goto("/");
  await expect(page.locator("[data-cashier=stalled]")).toContainText("Cashier paused since");
});
