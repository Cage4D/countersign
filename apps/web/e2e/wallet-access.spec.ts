import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";
/** Regression: MetaMask answered 4100 to every signature while the page still showed the wallet connected. */
test.setTimeout(120_000);

/** The user's MetaMask state: wagmi shows the account, but the wallet answers 4100 until access is granted again. */
async function revoke(page: import("@playwright/test").Page, grant: "approve" | "reject") {
  await page.evaluate((grant) => {
    const e = (window as any).ethereum; const orig = e.request; let allowed = false;
    (window as any).__asked = 0;
    e.request = async (a: any) => {
      if (a.method === "wallet_requestPermissions") {
        (window as any).__asked++;
        if (grant === "reject") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
        allowed = true; return [{ parentCapability: "eth_accounts" }];
      }
      if (!allowed && /^eth_sign|personal_sign/.test(a.method)) throw Object.assign(new Error("The requested method and/or account has not been authorized by the user."), { code: 4100 });
      return orig(a);
    };
  }, grant);
}

for (const grant of ["approve", "reject"] as const) test(`write after the wallet dropped access (${grant})`, async ({ page }) => {
  let posted = false;
  page.on("console", m => { if (m.type() === "warning" && /unexpected/.test(m.text())) console.log("WARN", m.text()); });
  await page.route(/\/chequebooks$/, r => r.request().method() === "POST" ? (posted = true, r.fulfill({ status: 418, body: "{}" })) : r.continue());
  await injectWallet(page);
  await page.goto("/p/1");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByRole("button", { name: /^Write 3 cheques$/ })).toBeEnabled({ timeout: 15_000 });
  await revoke(page, grant);
  await page.getByRole("button", { name: /^Write 3 cheques$/ }).click();
  if (grant === "approve") {
    await expect.poll(() => posted, { timeout: 30_000 }).toBe(true);
  } else {
    await expect(page.getByText("Cancelled. Nothing was signed.")).toBeVisible({ timeout: 15_000 });
    expect(posted).toBe(false);
  }
  expect(await page.evaluate(() => (window as any).__asked)).toBe(1);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});
