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

const WIDTHS = [1440, 390];

for (const width of WIDTHS) for (const [path, text] of PAGES) {
  test(`renders ${path} at ${width}px`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text()); });
    await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 20_000 });
    if (path === "/") {
      // The hero plays once on view and must land on its final frame: the seal badge fully shown.
      await page.locator(".cb-sets").scrollIntoViewIfNeeded();
      await page.waitForTimeout(4500);
      await expect.poll(() => page.locator(".cb-sets__badge").evaluate(el => getComputedStyle(el).opacity)).toBe("1");
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.waitForTimeout(1500);
    // Walk down the page (lazy content and live rows load as they scroll in), then back up.
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}${path.replace(/[^a-z0-9]+/gi, "_").slice(0, 40) || "_home"}.png`, fullPage: true });
    // No horizontal overflow at any width (the dev-only gallery is exempt).
    if (path !== "/dev/ui") expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
