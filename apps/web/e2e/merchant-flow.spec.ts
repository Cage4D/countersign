import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { getAddress, keccak256, parseEther, toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { FakeMerchantApi, routeChainToFork, startFork, type Fork } from "./merchant-fork.ts";
import { injectWallet } from "./wallet.ts";

/**
 * The merchant console end to end, on a local anvil fork of Aevum (see merchant-fork.ts): register, rename, CSV
 * export, create and deactivate a plan, change the payout, cancel the change, rotate the key card, webhooks (set, the
 * secret shown once, test, delivery log) and the domain record (DNS_RECORD_NOT_FOUND). The key cards are real (made in
 * this browser) and every PQ signature is checked by the real registry and verifier on the fork. No funded key and
 * nothing sent to Aevum. One browser for the whole flow, because the key cards live in its storage.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const PASS = "correct horse battery staple";
const PASS2 = "a second passphrase for the new card";
const PAYOUT = getAddress(privateKeyToAccount(generatePrivateKey()).address);
const NEW_PAYOUT = getAddress(privateKeyToAccount(generatePrivateKey()).address);

let fork: Fork, api: FakeMerchantApi, ctx: BrowserContext, page: Page, admin: Address, firstKey: Hex;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  fork = await startFork();
  ctx = await browser.newContext({ acceptDownloads: true });
  page = await ctx.newPage();
  admin = (await injectWallet(page, generatePrivateKey(), { fork: fork.url })).address;
  await fork.rpc("anvil_setBalance", [admin, toHex(parseEther("1"))]);
  await routeChainToFork(page, fork);
  api = new FakeMerchantApi(fork, admin);
  await api.install(page);
});
test.afterAll(async () => { await ctx?.close(); fork?.stop(); });

/** The key card asks for its passphrase unless it's still unlocked from "Keep unlocked for 5 min". */
async function unlock(pass: string) {
  const dialog = page.locator("form.cb-dialog").filter({ visible: true }); // each section has its own (closed) dialog
  await dialog.getByLabel("Passphrase").fill(pass);
  await dialog.getByRole("button", { name: "Unlock and sign" }).click();
}

/** Create, self-test, download and tick a key card in `scope`. */
async function makeCard(scope: Locator, pass: string) {
  // (not the unlock dialog's "Passphrase", which sits closed in the same section)
  await scope.locator("input[autocomplete=new-password]").and(scope.getByLabel("Passphrase", { exact: true })).fill(pass);
  await scope.getByLabel("Repeat passphrase").fill(pass);
  await scope.getByRole("button", { name: "Create key card" }).click();
  await expect(scope.getByText("Self-test passed")).toBeVisible({ timeout: 90_000 });
  const [dl] = await Promise.all([page.waitForEvent("download"), scope.getByRole("button", { name: "Download key card" }).click()]);
  const file = JSON.parse(readFileSync((await dl.path())!, "utf8"));
  await scope.getByText("I saved my key card somewhere safe").click();
  return keccak256(file.publicKey as Hex);
}

const onChain = async () => api.chainMerchant(await api.merchantId());
const tab = (name: string) => page.getByRole("navigation", { name: "Dashboard sections" }).getByRole("link", { name });

test("register: the key card seals the payout and the admin wallet sends registerMerchant", async () => {
  await page.goto("/merchant");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByLabel("Business name").fill("E2E Fork Shop");
  await page.getByLabel("Payout address").fill(PAYOUT);
  firstKey = await makeCard(page.getByRole("region", { name: "Step 2: key card" }), PASS);
  await page.getByRole("button", { name: "Seal payout and register" }).click();
  await unlock(PASS);
  await expect(page.getByText("Payout sealed with ML-DSA-65")).toBeVisible({ timeout: 60_000 });

  const m = await onChain();
  expect(m.admin).toBe(admin);
  expect(m.payout).toBe(PAYOUT);
  expect(m.pqKeyHash).toBe(firstKey);
  // Once /merchants/me answers with the merchant, the console swaps onboarding for the dashboard.
  await expect(page.getByRole("heading", { name: "E2E Fork Shop" })).toBeVisible({ timeout: 30_000 });
});

test("rename and CSV export", async () => {
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Business name").fill("E2E Fork Shop Ltd");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "E2E Fork Shop Ltd" })).toBeVisible();
  expect(api.calls.find(c => c.path === "/merchants/me/name")?.body).toEqual({ name: "E2E Fork Shop Ltd" });

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download CSV" }).click()]);
  expect(dl.suggestedFilename()).toBe("chequebook-events.csv");
  // (Playwright cancels a download whose response came from page.route, so read the same URL with the page's fetch.)
  const href = await page.getByRole("link", { name: "Download CSV" }).getAttribute("href");
  expect(await page.evaluate(h => fetch(h!).then(r => r.text()), href)).toMatch(/^block_number,tx_hash,log_index,event,/);
});

test("create a plan, then deactivate it", async () => {
  await tab("Plans").click();
  await page.getByLabel("Name").fill("Fork monthly");
  await page.getByLabel("Amount per cheque (tUSD8)").fill("1.25");
  await page.getByLabel("Number of cheques").fill("4");
  await page.getByRole("button", { name: "Create plan" }).click();
  const plans = page.getByRole("region", { name: "Your plans" });
  await expect(plans.getByText("Fork monthly")).toBeVisible({ timeout: 30_000 });
  const [plan] = await api.plans();
  expect(plan).toMatchObject({ name: "Fork monthly", amount: "1250000", count: 4, active: true });

  await plans.getByRole("button", { name: "Deactivate" }).click();
  await plans.getByRole("button", { name: "Deactivate plan" }).click();
  await expect(plans.getByText("Deactivated. Existing cheque books still cash on schedule.")).toBeVisible({ timeout: 30_000 });
  expect((await api.plans())[0]!.active).toBe(false);
});

test("change the payout, then cancel the change", async () => {
  await tab("Payout").click();
  await page.getByLabel("New payout address").fill(NEW_PAYOUT);
  await page.getByRole("button", { name: "Review change" }).click();
  await page.getByRole("button", { name: "Sign with key card" }).click();
  await unlock(PASS);
  // The fork mines at once, so "Submitted" gives way to the pending banner almost immediately: check the chain.
  await expect.poll(async () => (await onChain()).pendingPayout, { timeout: 60_000 }).toBe(NEW_PAYOUT);
  expect((await onChain()).payout).toBe(PAYOUT);

  // The dashboard picks the pending change up from /merchants/me.
  const banner = page.getByText(/Payout changing to/);
  await expect(banner).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Cancel change" }).click();
  await unlock(PASS);
  await expect.poll(async () => (await onChain()).pendingPayout, { timeout: 60_000 }).toBe("0x0000000000000000000000000000000000000000");
  await expect(banner).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByLabel("New payout address")).toBeVisible();
});

test("rotate the key card: both cards sign, the registry switches to the new one", async () => {
  await page.getByRole("button", { name: "Rotate key card…" }).click();
  const rotate = page.locator("section", { has: page.getByText("ROTATE KEY", { exact: true }) });
  const next = await makeCard(rotate, PASS2);
  await rotate.getByRole("button", { name: "Rotate to the new card" }).click();
  await unlock(PASS);  // step 1 of 2: the current card
  await unlock(PASS2); // step 2 of 2: the new card
  await expect.poll(async () => (await onChain()).pqKeyHash, { timeout: 60_000 }).toBe(next);
  expect(next).not.toBe(firstKey);
  // The dashboard follows: the current card is now the new one.
  await expect(page.getByText(`Sealed with key ${next.slice(2, 6)}…${next.slice(-4)}`).first()).toBeVisible({ timeout: 30_000 });
});

test("webhooks: save, the secret is shown once, test, delivery log", async () => {
  await tab("Webhooks").click();
  await page.getByLabel("Endpoint URL").fill("http://example.com/hook");
  await expect(page.getByText("Use an https:// URL.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save endpoint" })).toBeDisabled();
  await page.getByLabel("Endpoint URL").fill("https://example.com/hook");
  await page.getByRole("button", { name: "Save endpoint" }).click();
  const secret = page.getByText("Store this now; it won't be shown again");
  await expect(secret).toBeVisible();
  await expect(page.getByLabel("Signing secret")).toHaveValue(api.webhook.secret!);

  await page.getByRole("button", { name: "Send test" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your endpoint answered 200." })).toBeVisible();
  const log = page.getByRole("region", { name: "Delivery log" });
  await expect(log.getByRole("row").filter({ hasText: "ping" })).toContainText("Delivered");

  // After a reload the endpoint is kept and the secret is gone: the API never returns it again.
  await page.reload();
  await expect(page.getByLabel("Endpoint URL")).toHaveValue("https://example.com/hook", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Regenerate secret" })).toBeVisible();
  await expect(secret).toHaveCount(0);
  await expect(page.getByLabel("Signing secret")).toHaveCount(0);
});

test("domain: the TXT record to publish, and DNS_RECORD_NOT_FOUND until it's there", async () => {
  await tab("Settings").click();
  await page.getByLabel("Domain", { exact: true }).fill("fork-shop.example");
  await page.getByRole("button", { name: "Get the DNS record" }).click();
  await expect(page.getByText("Publish this TXT record at your DNS provider, then verify.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("_chequebook.fork-shop.example");
  await expect(page.getByLabel("Value", { exact: true })).toHaveValue(`chequebook-verify=${admin.toLowerCase()}`);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("We couldn't find the record yet. DNS can take a few minutes.")).toBeVisible();
});

/**
 * E2E_LIVE: the same console against the deployed API with a real registered merchant. Read-only (no transactions,
 * nothing changed). E2E_MERCHANT_KEY is that merchant's admin key, from your env only.
 */
test("live: a registered merchant signs in and the console loads", async ({ page: live }) => {
  test.skip(!process.env.E2E_LIVE || !process.env.E2E_MERCHANT_KEY, "set E2E_LIVE=1 and E2E_MERCHANT_KEY");
  await injectWallet(live, process.env.E2E_MERCHANT_KEY as Hex);
  await live.goto("/merchant");
  await live.getByRole("button", { name: "Connect wallet" }).first().click();
  await live.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(live.getByRole("button", { name: "Rename" })).toBeVisible({ timeout: 30_000 });
  for (const name of ["Plans", "Payout", "Webhooks", "Settings"]) {
    await live.getByRole("navigation", { name: "Dashboard sections" }).getByRole("link", { name }).click();
    await expect(live.locator(".cb-error, [role=alert]")).toHaveCount(0);
  }
});
