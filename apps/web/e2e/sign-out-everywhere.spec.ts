import { expect, test, type Page } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * /merchant/settings → "Sign out everywhere" (POST /v1/auth/logout-all). The session API is mocked: /merchants/me is
 * Northwind (its real public record, with the test wallet as admin) until logout-all succeeds, then 401, as the API
 * answers every session once the admin's epoch has moved on.
 */
test.setTimeout(90_000);

async function signedInAsMerchant(page: Page, logoutAll: (n: number) => { status: number; json: unknown }) {
  const me = await injectWallet(page);
  const merchant = await (await page.request.get("/v1/merchants/1/public")).json();
  let ended = false, calls = 0;
  await page.route(/\/v1\/merchants\/me(\?|$)/, r => ended
    ? r.fulfill({ status: 401, json: { error: { code: "UNAUTHORIZED", message: "this session was ended by \"sign out everywhere\"; sign in again" } } })
    : r.fulfill({ json: { ...merchant, admin: me.address.toLowerCase(), webhook: { url: null, configured: false } } }));
  await page.route(/\/v1\/merchants\/me\/(plans|chequebooks|webhook\/deliveries)/, r => r.fulfill({ json: { plans: [], books: [], deliveries: [] } }));
  await page.route(/\/v1\/auth\/logout-all$/, r => {
    const res = logoutAll(++calls);
    if (res.status === 200) ended = true;
    return r.fulfill(res);
  });
  await page.goto("/merchant/settings");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  const sessions = page.locator("section", { has: page.getByText("SESSIONS", { exact: true }) });
  await expect(sessions).toBeVisible({ timeout: 20_000 });
  return { sessions, calls: () => calls };
}

test("asks first; \"Keep me signed in\" sends nothing", async ({ page }) => {
  const { sessions, calls } = await signedInAsMerchant(page, () => ({ status: 200, json: { ok: true } }));
  await sessions.getByRole("button", { name: "Sign out everywhere" }).click();
  const confirm = sessions.getByRole("group", { name: "Confirm sign out everywhere" });
  await expect(confirm).toContainText("Sign out of every browser now?");
  await confirm.getByRole("button", { name: "Keep me signed in" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(sessions.getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
  expect(calls()).toBe(0);
});

test("a failed request says so and leaves you signed in", async ({ page }) => {
  const { sessions, calls } = await signedInAsMerchant(page, () => ({ status: 500, json: { error: { code: "INTERNAL", message: "boom" } } }));
  await sessions.getByRole("button", { name: "Sign out everywhere" }).click();
  await sessions.getByRole("button", { name: "Yes, sign out everywhere" }).click();
  await expect(sessions.locator(".cb-error, [role=alert]").first()).toBeVisible();
  expect(calls()).toBe(1);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
});

test("confirming ends the session here too: back to the sign-in prompt", async ({ page }) => {
  const { sessions, calls } = await signedInAsMerchant(page, () => ({ status: 200, json: { ok: true } }));
  await sessions.getByRole("button", { name: "Sign out everywhere" }).click();
  await sessions.getByRole("button", { name: "Yes, sign out everywhere" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("SESSIONS", { exact: true })).toHaveCount(0);
  expect(calls()).toBe(1);
});
