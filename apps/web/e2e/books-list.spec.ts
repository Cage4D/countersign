import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * Regression: a fully cashed book showed "1/3" in its mini, and an all-expired one "3/3". A running book's mini is its
 * next live cheque; a finished book's mini is its outcome, "cashed/N", void unless everything was cashed.
 * Built from a real demo book, statuses rewritten.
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
    book("b-exp", "Never Paid", ["EXPIRED", "EXPIRED", "EXPIRED"]),
  ] } }));
  await page.goto("/books");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();

  const row = (name: string) => page.locator(".cb-row", { hasText: name });
  await expect(row("All Cashed Ltd").locator(".cb-cheque--mini")).toContainText("3/3");
  await expect(row("All Cashed Ltd")).toContainText("All cashed");
  await expect(row("Midway Co").locator(".cb-cheque--mini")).toContainText("2/3");
  await expect(row("Midway Co")).toContainText("Upcoming");
  await expect(row("All Cashed Ltd").locator(".cb-cheque--mini")).not.toHaveClass(/is-void/);
  await expect(row("Ended Early").locator(".cb-cheque--mini")).toContainText("1/3");
  await expect(row("Ended Early").locator(".cb-cheque--mini")).toHaveClass(/is-void/);
  await expect(row("Ended Early")).toContainText("2 cancelled");
  await expect(row("Never Paid").locator(".cb-cheque--mini")).toContainText("0/3");
  await expect(row("Never Paid").locator(".cb-cheque--mini")).toHaveClass(/is-void/);
  await expect(row("Never Paid")).toContainText("Expired");
  if (process.env.SHOT) await page.locator("ul", { has: row("Midway Co") }).screenshot({ path: process.env.SHOT });
});
