import { readFileSync } from "node:fs";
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

  // Onboarding is one step at a time: Business first; the key card and register steps wait (inert) until it's done.
  const steps = page.getByRole("list", { name: "Registration steps" });
  await expect(steps.locator("[aria-current=step]")).toHaveText(/Business/, { timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Step 2: key card" })).toHaveAttribute("inert", "");
  await page.getByLabel("Business name").fill("E2E Test Shop");
  await expect(steps.locator("[aria-current=step]")).toHaveText(/Key card/);
  await expect(page.getByRole("region", { name: "Step 2: key card" })).not.toHaveAttribute("inert", "");
  await expect(page.getByRole("region", { name: "Step 3: register" })).toHaveAttribute("inert", "");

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

  // Regression (reported: "the tick does nothing"): before a download the tick is still clickable, on the box or its
  // text, and says why it won't stay ticked. After the download it ticks, and Register unlocks.
  const saved = page.getByRole("checkbox", { name: "I saved my key card somewhere safe" });
  const hint = page.getByText("Download your key card first, then tick this.");
  const register = page.getByRole("button", { name: "Seal payout and register" });
  await expect(saved).toBeEnabled();
  await page.getByText("I saved my key card somewhere safe").click();
  await expect(saved).not.toBeChecked();
  await expect(page.getByRole("alert").filter({ hasText: "Download your key card first, then tick this." })).toBeVisible();
  await expect(register).toBeDisabled();
  if (process.env.SHOT) await saved.locator("xpath=ancestor::div[contains(@class,'flex-col')][2]").screenshot({ path: process.env.SHOT.replace(".png", "-locked.png") });

  // The download is a blob link; it must arrive as a real key card file in this browser, then count as done.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download key card" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^chequebook-keycard-[0-9a-f]{8}\.json$/);
  const file = JSON.parse(readFileSync((await dl.path())!, "utf8"));
  expect(file).toMatchObject({ type: "chequebook-keycard", scheme: "ML-DSA-65", kdf: { name: "scrypt", N: 131072, r: 8, p: 1 }, cipher: { name: "AES-256-GCM" } });
  expect(JSON.stringify(file)).not.toMatch(/secret/i);
  await expect(hint).toHaveCount(0);
  await page.getByText("I saved my key card somewhere safe").click(); // the text, not the box: the whole label ticks it
  await expect(saved).toBeChecked();
  await expect(register).toBeEnabled();
  await expect(steps.locator("[aria-current=step]")).toHaveText(/Register/);
  // Before the transaction: what it needs, and the faucet hint for this fresh (empty) wallet.
  await expect(page.getByTestId("register-gas")).toHaveText("Gas: about 0.005 tQDAY · your wallet has 0.0000 tQDAY.");
  await expect(page.getByText("Your wallet has under 0.005 tQDAY for gas.")).toBeVisible();
});
