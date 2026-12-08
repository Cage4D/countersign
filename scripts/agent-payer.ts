/**
 * Agent as payer, from the command line (the logic is in agent/lib.ts; the agent's MCP tools are in agent-mcp.ts).
 * Testnet only (Aevum 44005). See docs/INTEGRATION.md §8.
 *
 *   pnpm --filter @chequebook/scripts agent-payer deploy --per 0.5 --total 1.5
 *       owner deploys a wallet for the agent: ≤ 0.5 tUSD8 a cheque, ≤ 1.5 tUSD8 in all. Then fund it with tUSD8.
 *       env: OWNER_PRIVATE_KEY, AGENT_ADDRESS (or AGENT_PRIVATE_KEY)
 *   pnpm --filter @chequebook/scripts agent-payer status
 *       env: AGENT_PRIVATE_KEY, AGENT_WALLET
 *   pnpm --filter @chequebook/scripts agent-payer pay <planId> [--dry-run]
 *       the agent writes a cheque book for the plan: approves the cheques on the wallet (where the limits are
 *       enforced), signs them, checks them the way the API does, and POSTs /v1/chequebooks. --dry-run sends nothing.
 *       env: AGENT_PRIVATE_KEY, AGENT_WALLET
 *   pnpm --filter @chequebook/scripts agent-payer revoke
 *       owner stops the agent: every cheque it wrote stops verifying, so none of them can be cashed.
 *       env: OWNER_PRIVATE_KEY, AGENT_WALLET
 *   pnpm --filter @chequebook/scripts agent-payer setcaps --per 0.5 --total 3 | setagent [address]
 *       owner changes the limits, or gives the wallet a new agent key (no address: AGENT_PRIVATE_KEY's, i.e. undo a revoke).
 *       env: OWNER_PRIVATE_KEY, AGENT_WALLET
 *   pnpm --filter @chequebook/scripts agent-payer fund 1.5 [--to 0x…]
 *       sends tUSD8 from FUNDER_PRIVATE_KEY (for Demo Day: Northwind's payout, DEMO_PAYOUT_PRIVATE_KEY) to the agent
 *       wallet, or with --to to any address (e.g. the presenter's payer wallet while the faucet is dry).
 *       env: FUNDER_PRIVATE_KEY, AGENT_WALLET
 * Optional env: RPC_URL (e.g. an anvil fork of Aevum), API_BASE (default the deployed API), WEB_BASE.
 */
import { getAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { AgentError, createAgent, createOwner, fundWallet, parseLimit, usd } from "./agent/lib.ts";

const env = (k: string) => { const v = process.env[k]; if (!v) throw new AgentError("MissingEnv", `${k} is not set`); return v; };
const flag = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const rpcUrl = process.env.RPC_URL;
const agent = () => createAgent({ agentKey: env("AGENT_PRIVATE_KEY") as Hex, wallet: env("AGENT_WALLET") as Address, rpcUrl, apiBase: process.env.API_BASE, webBase: process.env.WEB_BASE });
const owner = () => createOwner({ ownerKey: env("OWNER_PRIVATE_KEY") as Hex, rpcUrl });

const [cmd, arg] = process.argv.slice(2);
try {
  if (cmd === "deploy") {
    const o = owner();
    const a = getAddress(process.env.AGENT_ADDRESS ?? privateKeyToAccount(env("AGENT_PRIVATE_KEY") as Hex).address);
    const per = parseLimit(flag("--per") ?? "0.5"), total = parseLimit(flag("--total") ?? "1.5");
    const { wallet, hash } = await o.deploy(a, per, total);
    console.log(`AgentWallet ${wallet}\n  owner ${o.address}\n  agent ${a}\n  limits ${usd(per)} a cheque, ${usd(total)} in all\n  tx ${hash}`);
    console.log(`Next: send it tUSD8, then AGENT_WALLET=${wallet} agent-payer pay <planId>`);
  } else if (cmd === "status") {
    console.log(JSON.stringify(await agent().status(), null, 2));
  } else if (cmd === "pay" && arg) {
    const r = await agent().payPlan(Number(arg), { dryRun: process.argv.includes("--dry-run") });
    console.log(r.dryRun ? `dry run: ${r.cheques} cheques, ${r.total}; the approval would go through. Nothing sent.`
      : `approved ${r.cheques} cheques (${r.total}): ${r.approvalTx}\ncheque book ${r.bookId}: ${r.bookUrl}`);
    for (const w of r.warnings) console.log(`note: ${w}`);
  } else if (cmd === "setcaps") {
    const per = parseLimit(flag("--per") ?? ""), total = parseLimit(flag("--total") ?? "");
    console.log(`limits now ${usd(per)} a cheque, ${usd(total)} in all: ${await owner().setCaps(env("AGENT_WALLET") as Address, per, total)}`);
  } else if (cmd === "setagent") {
    const a = getAddress(arg ?? privateKeyToAccount(env("AGENT_PRIVATE_KEY") as Hex).address);
    console.log(`agent is now ${a}: ${await owner().setAgent(env("AGENT_WALLET") as Address, a)}`);
  } else if (cmd === "fund" && arg) {
    const to = getAddress(flag("--to") ?? env("AGENT_WALLET"));
    const r = await fundWallet({ funderKey: env("FUNDER_PRIVATE_KEY") as Hex, wallet: to, amount: parseLimit(arg), rpcUrl });
    console.log(`sent ${usd(parseLimit(arg))} from ${r.from}: ${r.hash}\n  ${to} now holds ${usd(r.walletBalance)}, sender has ${usd(r.funderBalance)} left`);
  } else if (cmd === "revoke") {
    console.log(`agent revoked: every cheque it wrote stops verifying. ${await owner().revoke(env("AGENT_WALLET") as Address)}`);
  } else {
    console.error("usage: agent-payer deploy [--per 0.5 --total 1.5] | status | pay <planId> [--dry-run] | revoke | setcaps --per 0.5 --total 3 | setagent [address] | fund <amount> [--to 0x…]");
    process.exit(1);
  }
} catch (e: any) {
  console.error(`agent-payer: ${e instanceof AgentError ? e.message : e?.shortMessage ?? e?.message ?? e}`);
  process.exit(1);
}
