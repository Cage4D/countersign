import { expect, test } from "@playwright/test";
import { AGENT_RUN } from "../lib/agent-run.ts";

/**
 * The product is Countersign. The old name stays only where integrators or the chain depend on it (webhook headers,
 * the DNS TXT record, the key card file format, the on-chain PQ domain), none of which is page copy.
 */
const PAGES = ["/", "/p/1", `/book/${AGENT_RUN.book}`, "/books", "/merchant", "/drill", "/demo", "/agent"];
const OLD = /chequebook/i; // the brand, in any case; the noun is "cheque book", with a space

for (const path of PAGES) {
  test(`${path} says Countersign`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("banner").getByRole("link", { name: "Countersign" })).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveTitle(/Countersign/);
    await page.waitForTimeout(1500); // live rows and client-only copy
    const text = await page.locator("body").innerText();
    expect(text.match(new RegExp(`.{0,40}${OLD.source}.{0,40}`, "i"))?.[0] ?? null).toBeNull();
    expect(await page.title()).not.toMatch(OLD);
  });
}

test("/demo-merchant is Northwind's site; its webhook line names Countersign", async ({ page }) => {
  await page.goto("/demo-merchant");
  await expect(page.getByText("Receives Countersign webhooks.")).toBeVisible({ timeout: 20_000 });
  expect(await page.locator("body").innerText()).not.toMatch(OLD);
});
