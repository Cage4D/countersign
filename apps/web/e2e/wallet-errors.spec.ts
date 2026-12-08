import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * Regression: a connect or network switch the wallet refused vanished silently (or read "Something went wrong").
 * Each known wallet error now gets its own line where the user clicked.
 */
async function failing(page: import("@playwright/test").Page, method: string, code: number, message: string) {
  await page.addInitScript(([method, code, message]) => {
    const w = window as any;
    const wrap = () => {
      const orig = w.ethereum.request;
      w.ethereum.request = async (a: any) => { if (a.method === method) throw Object.assign(new Error(message as string), { code }); return orig(a); };
    };
    if (w.ethereum) wrap(); else queueMicrotask(wrap);
  }, [method, code, message] as const);
}

test("a connect while the wallet already has a request open says so", async ({ page }) => {
  await injectWallet(page);
  await failing(page, "eth_requestAccounts", -32002, "Request of type 'wallet_requestPermissions' already pending");
  await page.goto("/p/1");
  await page.getByRole("button", { name: "Connect wallet" }).last().click();
  await expect(page.getByText("Your wallet already has a request waiting. Open your wallet to finish or close it, then try again.").first()).toBeVisible();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});

test("a rejected connect is a neutral 'Cancelled.'", async ({ page }) => {
  await injectWallet(page);
  await failing(page, "eth_requestAccounts", 4001, "User rejected the request.");
  await page.goto("/p/1");
  await page.getByRole("button", { name: "Connect wallet" }).last().click();
  await expect(page.getByRole("status").filter({ hasText: /^Cancelled\.$/ }).first()).toBeVisible();
});

test("a connect from the top bar that fails says why", async ({ page }) => {
  await injectWallet(page);
  await failing(page, "eth_requestAccounts", 4900, "Disconnected");
  await page.goto("/books");
  await page.locator("header").getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.locator("header").getByText("Your wallet is disconnected. Unlock it or reconnect, then try again.")).toBeVisible();
});
