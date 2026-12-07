import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * Regression: a fully cashed book still showed cheque 1 ("1/3") in its mini. The mini now shows the book's next
 * live cheque, or its last cheque once every cheque has finished. Built from a real demo book, statuses rewritten.
 */
const BOOK = "cmx4ovevj000c08l5edjqr9cs";
test("each book's mini shows where that book is", async ({ page }) => {
  const payer = await injectWallet(page);
  const real = await (await page.request.get(`/v1/chequebooks/${BOOK}`)).json();
  const book = (id: string, name: string, statuses: string[]) => ({
    ...real, id, payer: payer.address.toLowerCase(), merchant: { ...real.merchant, name },
    cheques: real.cheques.slice(0, 3).map((c: any, i: number) => ({ ...c, status: statuses[i] })),
  });
  await page.route(/\/v1\/chequebooks\?payer=/, r => r.fulfill({ json: { books: [
    book("b-done", "All Cashed Ltd", ["CASHED", "CASHED", "CASHED"]),
    book("b-mid", "Midway Co", ["CASHED", "UPCOMING", "UPCOMING"]),
    book("b-void", "Ended Early", ["CASHED", "CANCELLED", "CANCELLED"]),
  ] } }));
  await page.goto("/books");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();

  const row = (name: string) => page.locator(".cb-row", { hasText: name });
  await expect(row("All Cashed Ltd").locator(".cb-cheque--mini")).toContainText("3/3");
  await expect(row("All Cashed Ltd")).toContainText("All cashed");
  await expect(row("Midway Co").locator(".cb-cheque--mini")).toContainText("2/3");
  await expect(row("Midway Co")).toContainText("Upcoming");
  await expect(row("Ended Early").locator(".cb-cheque--mini")).toContainText("3/3");
  await expect(row("Ended Early").locator(".cb-cheque--mini")).toHaveClass(/is-void/);
  if (process.env.SHOT) await page.locator("ul", { has: row("Midway Co") }).screenshot({ path: process.env.SHOT });
});
