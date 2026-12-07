import { expect, test } from "@playwright/test";
import { injectWallet } from "./wallet.ts";

/**
 * Regression: in onboarding, "Create new" looked like a button but was the already-selected tab, so clicking it
 * did nothing visible. It's now a segmented switch; choosing a side shows that form and focuses its first field.
 * Signs in a fresh wallet (SIWE against the deployed API) and makes a real key card in this browser.
 */
test.setTimeout(120_000);
test("key card source switch, then create a card", async ({ page }) => {
  await injectWallet(page);
  await page.goto("/merchant");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const create = page.getByRole("radio", { name: "Create new" });
  const imp = page.getByRole("radio", { name: "Import a file" });
  await expect(create).toHaveAttribute("aria-checked", "true", { timeout: 20_000 });
  const form = page.locator(".cb-seg").locator("xpath=..");

  await imp.click();
  await expect(imp).toHaveAttribute("aria-checked", "true");
  await expect(form.getByLabel("Key card file")).toBeFocused();
  await expect(form.getByLabel("Repeat passphrase")).toHaveCount(0);

  await create.click();
  await expect(create).toHaveAttribute("aria-checked", "true");
  await expect(form.getByLabel("Passphrase", { exact: true })).toBeFocused();
  await expect(form.getByLabel("Key card file")).toHaveCount(0);

  // Keyboard: arrows move between the two, like any radio group.
  await create.focus();
  await page.keyboard.press("ArrowRight");
  await expect(imp).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(create).toHaveAttribute("aria-checked", "true");

  if (process.env.SHOT) await form.screenshot({ path: process.env.SHOT });

  const pass = "correct horse battery staple";
  await form.getByLabel("Passphrase", { exact: true }).fill(pass);
  await form.getByLabel("Repeat passphrase").fill(pass);
  await form.getByRole("button", { name: "Create key card" }).click();
  await expect(page.getByText("Self-test passed")).toBeVisible({ timeout: 60_000 });

  // The "saved" tick unlocks only after a download, and says so while it's locked.
  const saved = page.getByRole("checkbox", { name: "I saved my key card somewhere safe" });
  await expect(saved).toBeDisabled();
  await expect(page.getByText("Download your key card first, then tick this.")).toBeVisible();
  if (process.env.SHOT) await saved.locator("xpath=ancestor::div[contains(@class,'flex-col')][2]").screenshot({ path: process.env.SHOT.replace(".png", "-locked.png") });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download key card" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^chequebook-keycard-[0-9a-f]{8}\.json$/);
  await expect(page.getByText("Download your key card first, then tick this.")).toHaveCount(0);
  await saved.check();
  await expect(saved).toBeChecked();
});
