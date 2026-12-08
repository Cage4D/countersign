/**
 * Agent as payer: an AI agent (or any automated key) pays a Chequebook plan from an AgentWallet, an ERC-1271 smart
 * wallet with a hard cap, through the normal API. Testnet only (Aevum 44005). See docs/INTEGRATION.md §8.
 *
 *   pnpm --filter @chequebook/scripts agent-payer deploy --per 0.5 --total 1.5
 *       owner deploys a wallet for the agent: ≤ 0.5 tUSD8 a cheque, ≤ 1.5 tUSD8 ever. Then fund it with tUSD8.
 *       env: OWNER_PRIVATE_KEY, AGENT_ADDRESS (or AGENT_PRIVATE_KEY)
 *   pnpm --filter @chequebook/scripts agent-payer pay <planId> [--dry-run]
 *       the agent writes a cheque book for the plan: approves the cheques on the wallet (where the caps are enforced),
 *       signs them with its own key, checks them the way the API does, and POSTs /v1/chequebooks.
 *       --dry-run: everything up to the approval, then prints what it would send.
 *       --no-post: approves and checks on-chain but doesn't POST (for an anvil fork, which the API can't see).
 *       env: AGENT_PRIVATE_KEY, AGENT_WALLET
 *   pnpm --filter @chequebook/scripts agent-payer revoke
 *       owner stops the agent: every cheque it wrote stops verifying, so none of them can be cashed.
 *       env: OWNER_PRIVATE_KEY, AGENT_WALLET
 * Optional env: RPC_URL (e.g. an anvil fork of Aevum), API_BASE (default the deployed API).
 */
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatUnits, getAddress, http, parseSignature, parseUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, chequeBook, REGISTRY, TUSD8, tusd8Abi } from "@chequebook/shared";

const root = new URL("..", import.meta.url).pathname;
const artifact = JSON.parse(readFileSync(`${root}contracts/out/AgentWallet.sol/AgentWallet.json`, "utf8"));
const abi = artifact.abi as readonly unknown[] as any;
const RPC = process.env.RPC_URL ?? aevum.rpcUrls.default.http[0];
const BASE = (process.env.API_BASE ?? "https://chequebook-api.vercel.app").replace(/\/$/, "") + "/v1";
const pub = createPublicClient({ chain: aevum, cacheTime: 0, transport: http(RPC) });
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} is not set`); return v; };
const signer = (k: string) => privateKeyToAccount(env(k) as Hex);
const send = (acct: ReturnType<typeof signer>) => createWalletClient({ account: acct, chain: aevum, transport: http(RPC) });
const usd = (v: bigint) => `${formatUnits(v, 6)} tUSD8`;
const flag = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

async function testnetOnly() {
  const id = await pub.getChainId();
  if (id !== 44005) throw new Error(`refusing to run on chain ${id}: the agent wallet is testnet only (Aevum 44005)`);
}

async function deploy() {
  const owner = signer("OWNER_PRIVATE_KEY");
  const agent = getAddress(process.env.AGENT_ADDRESS ?? signer("AGENT_PRIVATE_KEY").address);
  const per = parseUnits(flag("--per") ?? "0.5", 6), total = parseUnits(flag("--total") ?? "1.5", 6);
  if (per > total) throw new Error("--per can't be more than --total");
  const hash = await send(owner).deployContract({
    abi, bytecode: artifact.bytecode.object as Hex, args: [TUSD8, REGISTRY, owner.address, agent, per, total], type: "legacy", gas: 1_500_000n,
  });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`AgentWallet ${r.contractAddress}\n  owner ${owner.address}\n  agent ${agent}\n  caps ${usd(per)} a cheque, ${usd(total)} in all\n  tx ${hash}`);
  console.log(`Next: send it tUSD8, then AGENT_WALLET=${r.contractAddress} agent-payer pay <planId>`);
}

async function pay(planId: number, dryRun: boolean, noPost: boolean) {
  const agent = signer("AGENT_PRIVATE_KEY");
  const wallet = getAddress(env("AGENT_WALLET"));
  const read = (functionName: string, args: unknown[] = []) => pub.readContract({ address: wallet, abi, functionName, args }) as Promise<any>;

  const res = await fetch(`${BASE}/plans/${planId}`);
  if (!res.ok) throw new Error(`plan ${planId}: ${res.status} ${await res.text()}`);
  const plan = await res.json();
  if (!plan.active) throw new Error(`plan ${planId} is not active`);
  // The API checks the start against its own clock, so use that, not this machine's.
  const startTime = BigInt(Math.floor(Date.parse(res.headers.get("date") ?? new Date().toUTCString()) / 1000));
  const terms = { amount: BigInt(plan.amount), interval: BigInt(plan.interval), count: plan.count, cashWindow: BigInt(plan.cashWindow) };
  const cheques = chequeBook(BigInt(planId), terms, wallet, startTime);
  const total = terms.amount * BigInt(terms.count);
  console.log(`${plan.merchant.name} · ${plan.name}: ${terms.count} × ${usd(terms.amount)} = ${usd(total)}, from ${wallet}`);

  // The wallet enforces the caps; checking first saves a reverted transaction and says why.
  const [onChainAgent, per, cap, committed, balance] = await Promise.all([
    read("agent"), read("perChequeCap"), read("totalCap"), read("committed"),
    pub.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [wallet] }),
  ]) as [Address, bigint, bigint, bigint, bigint];
  if (getAddress(onChainAgent) !== agent.address) throw new Error(`this key (${agent.address}) is not the wallet's agent (${onChainAgent}): revoked or rotated`);
  if (terms.amount > per) throw new Error(`each cheque is ${usd(terms.amount)}; the owner allows at most ${usd(per)} a cheque`);
  if (committed + total > cap) throw new Error(`this book needs ${usd(total)}; ${usd(cap - committed)} of the ${usd(cap)} cap is left`);
  if (balance < terms.amount) console.log(`note: the wallet holds ${usd(balance)}; cheques will bounce until it's topped up`);

  const approvals = cheques.map(c => ({ amount: terms.amount, validAfter: c.validAfter, validBefore: c.validBefore, nonce: c.nonce }));
  const sigs = await Promise.all(cheques.map(async c => {
    const signature = await agent.signTypedData(c.typedData as any);
    const { r, s, v } = parseSignature(signature);
    return { i: c.i, v: Number(v), r, s, signature };
  }));
  const body = { planId, payer: wallet, startTime: Number(startTime), cheques: sigs.map(({ i, v, r, s }) => ({ i, v, r, s })) };
  if (dryRun) {
    await pub.simulateContract({ address: wallet, abi, functionName: "approveCheques", args: [approvals], account: agent });
    console.log("dry run: the approval would go through. Would POST /v1/chequebooks:\n" + JSON.stringify(body, null, 2));
    return;
  }

  const gas = await pub.getBalance({ address: agent.address });
  if (gas === 0n) throw new Error(`the agent (${agent.address}) has no tQDAY for gas: the approval is one transaction, about 0.0003 tQDAY`);
  const hash = await send(agent).writeContract({ address: wallet, abi, functionName: "approveCheques", args: [approvals], type: "legacy", gas: 120_000n + 70_000n * BigInt(cheques.length) });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`approveCheques reverted: ${hash}`);
  console.log(`approved ${cheques.length} cheques on the wallet: ${hash}`);

  // The API's own check (ERC-1271 through the chain), before posting.
  for (const c of cheques) {
    const ok = await pub.verifyTypedData({ address: wallet, ...(c.typedData as any), signature: sigs[c.i]!.signature });
    if (!ok) throw new Error(`cheque ${c.i} doesn't verify against the wallet`);
  }
  if (noPost) { console.log("verified as the API would; not posted (--no-post):\n" + JSON.stringify(body)); return; }
  const post = await fetch(`${BASE}/chequebooks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const book = await post.json();
  if (!post.ok) throw new Error(`POST /chequebooks → ${post.status} ${JSON.stringify(book)}`);
  console.log(`cheque book ${book.id}${book.warnings?.length ? ` (${book.warnings.join(", ")})` : ""}`);
}

async function revoke() {
  const owner = signer("OWNER_PRIVATE_KEY");
  const wallet = getAddress(env("AGENT_WALLET"));
  const hash = await send(owner).writeContract({ address: wallet, abi, functionName: "revoke", type: "legacy", gas: 60_000n });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`agent revoked: every cheque it wrote stops verifying. ${hash}`);
}

const [cmd, arg] = process.argv.slice(2);
try {
  await testnetOnly();
  if (cmd === "deploy") await deploy();
  else if (cmd === "pay" && arg) await pay(Number(arg), process.argv.includes("--dry-run"), process.argv.includes("--no-post"));
  else if (cmd === "revoke") await revoke();
  else { console.error("usage: agent-payer deploy [--per 0.5 --total 1.5] | pay <planId> [--dry-run | --no-post] | revoke"); process.exit(1); }
} catch (e: any) {
  // One line: viem's errors carry the decoded revert (e.g. OverTotalCap) in shortMessage / the cause chain.
  const reason = e?.cause?.data?.errorName ? `${e.cause.data.errorName}(${(e.cause.data.args ?? []).join(", ")})` : null;
  console.error(`agent-payer: ${reason ?? e?.shortMessage ?? e?.message ?? e}`);
  process.exit(1);
}
