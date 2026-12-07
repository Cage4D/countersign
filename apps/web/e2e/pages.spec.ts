import { expect, test } from "@playwright/test";

/** Every route renders against the live API with no uncaught errors. Uses real data from the Dec 1 demo run. */
const BOOK = "cmx4ovevj000c08l5edjqr9cs";
const RECEIPT = "/r/0xdb8de11ae1f1d8f2ea50d09856385c8117164ca27b990221004a9c6344d5a6a1/3";
const SHOTS = process.env.SHOTS_DIR;

const PAGES: [string, RegExp][] = [
  ["/", /Chequebook|cheque/i],
  ["/p/1", /Write 3 cheques|Connect/i],
  [`/book/${BOOK}`, /of 3 cashed/],
  ["/books", /Your cheque books/],
  [RECEIPT, /Cheque cashed/],
  ["/merchant", /Merchant console/],
  ["/drill", /Redirect payouts to attacker|demo deployment/],
  ["/demo-merchant", /northwind/i],
  [`/demo?plan=1&book=${BOOK}`, /JUDGE PATH/],
  ["/dev/ui", /./],
];

for (const [path, text] of PAGES) {
  test(`renders ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${path.replace(/[^a-z0-9]+/gi, "_") || "home"}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}
