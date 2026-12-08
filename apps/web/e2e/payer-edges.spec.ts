import { expect, test, type Page } from "@playwright/test";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { injectWallet } from "./wallet.ts";

/**
 * Payer edge cases (spec §5.1, §5.2) with the injected test wallet. Plan 1 and the API's config are live; only the
 * writes and the pieces a case needs are mocked: POST /chequebooks never reaches the API, nothing is cancelled for real.
 */
test.setTimeout(120_000);
test.use({ reducedMotion: "reduce" }); // 250 ms between signatures instead of the dust beat

/** Wraps the injected wallet: counts signatures, can reject the Nth, delay each, or switch account. */
async function controlWallet(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const hook = () => {
      const e = w.ethereum, orig = e.request, on = e.on;
      w.__ctl = { signs: 0, rejectAt: 0, delay: 0, listeners: {} as Record<string, Function[]>, account: null as string | null };
      e.on = (ev: string, f: Function) => { (w.__ctl.listeners[ev] ??= []).push(f); return on(ev, f); };
      e.request = async (a: any) => {
        const c = w.__ctl;
        if (c.account && (a.method === "eth_accounts" || a.method === "eth_requestAccounts")) return [c.account];
        if (a.method === "eth_signTypedData_v4") {
          c.signs++;
          if (c.delay) await new Promise(r => setTimeout(r, c.delay));
          if (c.rejectAt && c.signs === c.rejectAt) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
        }
        return orig(a);
      };
    };
    if (w.ethereum) hook(); else queueMicrotask(hook);
  });
}
const ctl = (page: Page, patch: Record<string, unknown>) => page.evaluate(p => Object.assign((window as any).__ctl, p), patch);

async function openPlan(page: Page) {
  await page.goto("/p/1");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByRole("button", { name: /^Write 3 cheques$/ })).toBeEnabled({ timeout: 20_000 });
}

test("reject mid-book, then resume: signatures kept, one POST with all three", async ({ page }) => {
  const posts: any[] = [];
  await page.route(/\/v1\/chequebooks$/, r => r.request().method() === "POST"
    ? (posts.push(r.request().postDataJSON()), r.fulfill({ status: 201, json: { id: "e2e-book", warnings: [] } }))
    : r.continue());
  await page.route(/\/v1\/chequebooks\/e2e-book/, r => r.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: "x" } } }));
  await injectWallet(page);
  await controlWallet(page);
  await openPlan(page);
  await ctl(page, { rejectAt: 2 });

  await page.getByRole("button", { name: /^Write 3 cheques$/ }).click();
  await expect(page.getByText("Cancelled. Your 1 signed cheque is kept until you leave this page.")).toBeVisible();
  await expect(page.getByRole("group", { name: "1 of 3 signed" })).toBeVisible();
  // The start can't move now: it would change every nonce and void the kept signature.
  await expect(page.locator("#start-time")).toBeDisabled();
  expect(posts).toHaveLength(0);

  await page.getByRole("button", { name: "Resume: 2 left" }).click();
  await page.waitForURL(/\/book\/e2e-book/);
  expect(posts).toHaveLength(1);
  expect(posts[0].cheques.map((c: any) => c.i)).toEqual([0, 1, 2]);
  // 4 wallet prompts in all: cheque 1, the rejected cheque 2, then 2 and 3. Cheque 1 wasn't signed twice.
  expect(await page.evaluate(() => (window as any).__ctl.signs)).toBe(4);
});

test("BOOK_EXISTS offers \"Open your book\" for that plan", async ({ page }) => {
  const payer = await injectWallet(page);
  await page.route(/\/v1\/chequebooks$/, r => r.request().method() === "POST"
    ? r.fulfill({ status: 409, json: { error: { code: "BOOK_EXISTS", message: "a chequebook with this plan, payer and startTime already exists" } } })
    : r.continue());
  await page.route(/\/v1\/chequebooks\?payer=/, r => r.fulfill({ json: { books: [
    { id: "other-plan-book", planId: 2, payer: payer.address.toLowerCase(), cheques: [] },
    { id: "existing-book", planId: 1, payer: payer.address.toLowerCase(), cheques: [] },
  ] } }));
  await openPlan(page);
  await page.getByRole("button", { name: /^Write 3 cheques$/ }).click();
  await expect(page.getByText("You've already written this cheque book.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Open your book" })).toHaveAttribute("href", "/book/existing-book");
});

test("a different account clears the kept signatures", async ({ page }) => {
  await injectWallet(page);
  await controlWallet(page);
  await openPlan(page);
  await ctl(page, { rejectAt: 2 });
  await page.getByRole("button", { name: /^Write 3 cheques$/ }).click();
  await expect(page.getByRole("button", { name: "Resume: 2 left" })).toBeVisible();

  // The wallet switches account: every nonce (and the payer) changes, so the book starts over.
  const other = privateKeyToAccount(generatePrivateKey()).address;
  await page.evaluate(addr => { const c = (window as any).__ctl; c.account = addr; (c.listeners.accountsChanged ?? []).forEach((f: Function) => f([addr])); }, other);
  await expect(page.getByRole("button", { name: /^Write 3 cheques$/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "0 of 3 signed" })).toBeVisible();
  await expect(page.locator("#start-time")).toBeEnabled();
});

/** A real demo book with its cheques rewritten to be in the future, the payer and the merchant's notice as given. */
async function mockBook(page: Page, opts: { payer: string; pending: boolean }) {
  const BOOK = "cmx4ovevj000c08l5edjqr9cs";
  const res = await page.request.get(`/v1/chequebooks/${BOOK}`);
  const real = await res.json();
  const now = Date.parse(res.headers()["date"] ?? new Date().toUTCString());
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const book = {
    ...real, payer: opts.payer.toLowerCase(),
    cheques: real.cheques.slice(0, 3).map((c: any, i: number) => ({ ...c, status: "UPCOMING", cashTx: null, cashTxUrl: null, cancelTx: null, cancelTxUrl: null,
      dueAt: iso(3_600_000 + i * 120_000), expiresAt: iso(3_900_000 + i * 120_000) })),
  };
  await page.route(`**/v1/chequebooks/${BOOK}`, r => r.fulfill({ json: book }));
  const merchant = await (await page.request.get(`/v1/merchants/${real.merchant.id}/public`)).json();
  await page.route(`**/v1/merchants/${real.merchant.id}/public`, r => r.fulfill({ json: {
    ...merchant, pendingChange: opts.pending ? { newPayout: "0x1111111111111111111111111111111111111111", activeAt: iso(120_000) } : null,
  } }));
  const cancels: number[] = [];
  await page.route(new RegExp(`/v1/chequebooks/${BOOK}/cheques/(\\d+)/cancel`), r => {
    cancels.push(Number(/cheques\/(\d+)\/cancel/.exec(r.request().url())![1]));
    return r.fulfill({ status: 202, json: { status: "CANCEL_REQUESTED" } });
  });
  await page.goto(`/book/${BOOK}`);
  return { cancels, merchantName: merchant.name as string };
}

test("someone else's book: no Cancel, and it says only the payer can", async ({ page }) => {
  await injectWallet(page);
  const payer = privateKeyToAccount(generatePrivateKey()).address;
  await mockBook(page, { payer, pending: true });
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByText(/Only the wallet that wrote this book \(0x.+\) can cancel its cheques\./)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel my remaining cheques" })).toBeDisabled();
});

test("route-change notice, then \"Cancel my remaining cheques\" counts through each signature", async ({ page }) => {
  const me = await injectWallet(page);
  await controlWallet(page);
  const { cancels, merchantName } = await mockBook(page, { payer: me.address, pending: true });
  await page.getByRole("button", { name: "Connect wallet" }).first().click();

  const notice = page.locator(".cb-notice", { hasText: "is changing where your cheques pay" });
  await expect(notice).toContainText(`${merchantName.split(" ")[0]} is changing where your cheques pay`);
  await expect(notice).toContainText("New payout 0x1111…1111");
  await expect(notice).toContainText("signed with their post-quantum key. You can cancel your remaining cheques before then.");

  await ctl(page, { delay: 700 });
  const btn = notice.getByRole("button", { name: /Cancel my remaining cheques|Signing/ });
  await btn.click();
  await expect(btn).toHaveText("Signing 1 of 3");
  await expect(btn).toHaveText("Signing 2 of 3");
  await expect(btn).toHaveText("Signing 3 of 3");
  await expect.poll(() => cancels.slice().sort()).toEqual([0, 1, 2]);
});
