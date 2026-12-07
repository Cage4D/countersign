import { expect, test } from "@playwright/test";

/** Spec §11: the drill shows two mined reverts and an unchanged payout. Opt-in (spends the attacker's test gas). */
test.skip(!process.env.E2E_LIVE, "set E2E_LIVE=1 to run the live drill");
test.setTimeout(3 * 60_000);

test("Q-Day drill: forged and replayed PQ signatures both revert on-chain", async ({ page }) => {
  await page.goto("/drill");
  await page.getByRole("button", { name: "Redirect payouts to attacker" }).click();
  await expect(page.getByText("Payout unchanged.")).toBeVisible({ timeout: 150_000 });
  // Both attacks are mined and revert. The replay reverts with BadPQSignature only while its specimen is
  // under 23 h old (`make drill` refreshes it); after that the signed deadline trips first (PQDeadlinePassed).
  await expect(page.getByText(/Mined ✓ · Reverted: /)).toHaveCount(2);
  await expect(page.locator(".cb-attack").filter({ hasText: "Forged post-quantum signature" })).toContainText("Reverted: BadPQSignature");
  await expect(page.getByRole("link", { name: /Now change it the right way/ })).toBeVisible();
});
