import { expect, test } from "@playwright/test";
import { AGENT_RUN } from "../lib/agent-run.ts";

/**
 * The home page's agent section: it's static, so this checks it against the live API (the book really is the agent
 * wallet's, for that plan, all cashed) and that its links go where they say.
 */
test.setTimeout(60_000);

test("the agent section shows the live run and links to it", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Let an AI agent pay, within limits you set." });
  await expect(section).toBeVisible({ timeout: 20_000 });
  await expect(section.getByRole("heading", { level: 3 })).toHaveText([
    "Limits enforced on-chain", "The same book a person writes", "One call stops it", "An agent paid a real plan",
  ]);

  const run = section.getByTestId("agent-run");
  await expect(run).toContainText(`${AGENT_RUN.perCheque} tUSD8`);
  await expect(run).toContainText(`${AGENT_RUN.total} tUSD8`);
  await expect(run).toContainText(`${AGENT_RUN.cheques} of ${AGENT_RUN.cheques} cashed`);
  await expect(run.getByRole("link", { name: /0x3D8B…6B70/ })).toHaveAttribute("href", new RegExp(`/address/${AGENT_RUN.wallet}$`));
  await expect(run.getByRole("link", { name: /0xae3a/ })).toHaveAttribute("href", new RegExp(`/tx/${AGENT_RUN.approveTx}$`));
  await expect(section.getByRole("link", { name: "How it works, Integration guide", exact: true })).toHaveAttribute("href", /docs\/INTEGRATION\.md#8-agent-as-payer/);

  // What the box claims is what the API says.
  const book = await (await page.request.get(`/v1/chequebooks/${AGENT_RUN.book}`)).json();
  expect(book.payer).toBe(AGENT_RUN.wallet.toLowerCase());
  expect(`${book.merchant.name} · ${book.plan.name}`).toBe(AGENT_RUN.plan);
  expect(book.plan.amountDisplay).toBe(AGENT_RUN.perCheque);
  expect(book.cheques.map((c: { status: string }) => c.status)).toEqual(Array(AGENT_RUN.cheques).fill("CASHED"));

  await run.getByRole("link", { name: "Open the agent's book" }).click();
  await expect(page).toHaveURL(new RegExp(`/book/${AGENT_RUN.book}$`));
  await expect(page.getByText(`${AGENT_RUN.cheques} of ${AGENT_RUN.cheques} cashed`).first()).toBeVisible({ timeout: 20_000 });
});
