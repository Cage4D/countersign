import { expect, test } from "@playwright/test";
import { createPublicClient, formatUnits, getAddress, http, parseEther, toHex, type Address } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { aevum, TUSD8, tusd8Abi } from "@chequebook/shared";
import { AGENT_RUN } from "../lib/agent-run.ts";
import { agentWalletAbi } from "../lib/agent-wallet.ts";
import { routeChainToFork, startFork } from "./merchant-fork.ts";
import { injectWallet } from "./wallet.ts";

/**
 * /agent: the deployed AgentWallet, read from the chain. The owner's Revoke runs only on a local anvil fork, with the
 * owner impersonated (no key): nothing is sent to Aevum, and the live agent keeps running.
 */
test.setTimeout(120_000);
const WALLET = getAddress(AGENT_RUN.wallet);
const usd = (v: bigint) => { const s = formatUnits(v, 6); return `${s.includes(".") ? s : `${s}.0`} tUSD8`; };
const readWallet = async (rpc: string) => {
  const pub = createPublicClient({ chain: aevum, transport: http(rpc) });
  const r = (functionName: "owner" | "agent" | "perChequeCap" | "totalCap" | "committed") => pub.readContract({ address: WALLET, abi: agentWalletAbi, functionName });
  const [owner, agent, per, total, committed, balance] = await Promise.all([r("owner"), r("agent"), r("perChequeCap"), r("totalCap"), r("committed"),
    pub.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [WALLET] })]);
  return { owner: owner as Address, agent: agent as Address, per: per as bigint, total: total as bigint, committed: committed as bigint, balance: balance as bigint };
};

test("the page's numbers are the chain's", async ({ page }) => {
  const w = await readWallet(aevum.rpcUrls.default.http[0]);
  await page.goto("/agent");
  const box = page.getByTestId("agent-wallet");
  await expect(box.getByTestId("per-cheque")).toHaveText(usd(w.per), { timeout: 30_000 });
  await expect(box.getByTestId("total-limit")).toHaveText(usd(w.total));
  await expect(box.getByTestId("committed")).toHaveText(usd(w.committed));
  await expect(box.getByTestId("left")).toHaveText(`${usd(w.total > w.committed ? w.total - w.committed : 0n)} left`);
  await expect(box.getByTestId("balance")).toHaveText(usd(w.balance));
  await expect(box.getByRole("meter", { name: "Committed of the total limit" })).toHaveAttribute("aria-valuenow", String(Number((w.committed * 10_000n) / w.total) / 100));
  await expect(box.getByRole("button", { name: `Copy owner address ${w.owner.slice(0, 6)}…${w.owner.slice(-4)}` })).toBeVisible();
  // The books it wrote, linked.
  await expect(page.getByRole("region", { name: "Books the agent wrote" }).getByRole("link", { name: "Northwind Hosting · Starter" }).first())
    .toHaveAttribute("href", `/book/${AGENT_RUN.book}`);
  await expect(page.getByRole("button", { name: "Revoke agent" })).toHaveCount(0);
});

test("a connected wallet that isn't the owner sees no Revoke", async ({ page }) => {
  await injectWallet(page, generatePrivateKey());
  await page.goto("/agent");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByRole("banner").getByRole("button", { name: /^Copy your address/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("committed")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  await expect(page.getByRole("button", { name: "Revoke agent" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Owner" })).toHaveCount(0);
});

test("the owner revokes the agent (on a fork), after a Keep it running", async ({ page }) => {
  test.setTimeout(240_000);
  const fork = await startFork();
  try {
    const live = await readWallet(aevum.rpcUrls.default.http[0]);
    await fork.rpc("anvil_setBalance", [live.owner, toHex(parseEther("1"))]);
    // A state unlike the live one (where committed = the total limit): 0.5 committed, so 1.0 left. Slot 4 is `committed`.
    await fork.rpc("anvil_setStorageAt", [WALLET, toHex(4, { size: 32 }), toHex(500_000n, { size: 32 })]);
    await injectWallet(page, generatePrivateKey(), { fork: fork.url, impersonate: live.owner });
    await routeChainToFork(page, fork);
    await page.goto("/agent");
    await page.getByRole("button", { name: "Connect wallet" }).first().click();

    await expect(page.getByTestId("committed")).toHaveText("0.5 tUSD8", { timeout: 30_000 });
    await expect(page.getByTestId("left")).toHaveText(`${usd(live.total - 500_000n)} left`);
    await expect(page.getByRole("meter", { name: "Committed of the total limit" })).toHaveAttribute("aria-valuenow", String(Number((500_000n * 10_000n) / live.total) / 100));

    const owner = page.getByRole("region", { name: "Owner" });
    await owner.getByRole("button", { name: "Revoke agent" }).click({ timeout: 30_000 });
    await owner.getByRole("button", { name: "Keep it running" }).click();
    await expect(owner.getByRole("group", { name: "Confirm revoke" })).toHaveCount(0);
    expect((await readWallet(fork.url)).agent).toBe(live.agent); // nothing sent

    await owner.getByRole("button", { name: "Revoke agent" }).click();
    await owner.getByRole("button", { name: "Yes, revoke" }).click();
    await expect(owner.getByText("Agent revoked.")).toBeVisible({ timeout: 60_000 });
    expect((await readWallet(fork.url)).agent).toBe("0x0000000000000000000000000000000000000000");
    await expect(page.getByText("Agent revoked", { exact: true })).toBeVisible({ timeout: 30_000 }); // the banner, from the chain
    await expect(page.getByTestId("agent-key")).toHaveText("None (revoked)");
    // Aevum itself is untouched.
    expect((await readWallet(aevum.rpcUrls.default.http[0])).agent).toBe(live.agent);
  } finally { fork.stop(); }
});
