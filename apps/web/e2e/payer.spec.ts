import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * Spec §11: plan link → write 3 cheques → book shows Upcoming → nudge → Cashed, against the deployed API and chain.
 * Writes a real book for a fresh wallet (funded once by the demo faucet), then cancels what's left.
 * Opt-in: E2E_LIVE=1 (it spends faucet funds and needs demo mode). Needs the cron ticks running (`make cron-resume`):
 * the demo nudge sends the cash tx, but only the txtrack tick moves a cheque from Cashing to Cashed.
 */
test.skip(!process.env.E2E_LIVE, "set E2E_LIVE=1 to run the live payer flow");
test.setTimeout(6 * 60_000);

test("write a cheque book, cash cheque 1, cancel the rest", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  const payer = await injectWallet(page);
  test.info().annotations.push({ type: "payer", description: payer.address });
  await page.goto(`/p/${process.env.E2E_PLAN ?? "1"}`);

  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByText(payer.address.slice(0, 6), { exact: false }).first()).toBeVisible();

  // Fresh wallet: fund it from the demo faucet before cheque 1 is due.
  await page.getByRole("button", { name: "Get test funds" }).click();
  await expect(page.getByText(/Sending test funds|Test funds arrived/)).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: /^Write 3 cheques$/ }).click();
  await page.waitForURL(/\/book\/[a-z0-9]+/, { timeout: 60_000 });
  await expect(page.getByText("0 of 3 cashed")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".cb-row").filter({ hasText: "Upcoming" })).toHaveCount(3);

  // Cheque 1 is due ~30 s after writing; nudge the cashier instead of waiting for the minute tick.
  const nudge = page.getByRole("button", { name: "Cash due cheques now" });
  await expect(nudge).toBeVisible({ timeout: 90_000 });
  await expect(async () => {
    if (await nudge.isEnabled().catch(() => false)) await nudge.click();
    await expect(page.getByText("1 of 3 cashed")).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 150_000, intervals: [12_000] });
  await expect(page.getByRole("link", { name: "Receipt" })).toBeVisible({ timeout: 30_000 });

  // Clean up: gasless cancel of the remaining two, one row at a time.
  for (let k = 0; k < 2; k++) {
    await page.locator(".cb-row").getByRole("button", { name: "Cancel", exact: true }).first().click();
    await expect(page.locator(".cb-row").filter({ hasText: /Cancelling|Cancelled/ })).toHaveCount(k + 1, { timeout: 30_000 });
  }
  expect(errors).toEqual([]);
});
