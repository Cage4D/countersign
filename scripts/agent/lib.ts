/**
 * Agent as payer, as a library: an AI agent (or any automated key) pays Countersign plans from an AgentWallet, an
 * ERC-1271 wallet whose owner set a per-cheque limit and a total limit (docs/INTEGRATION.md §8). Used by the CLI
 * (agent-payer.ts), the MCP server (agent-mcp.ts) and the scripted demo (agent-demo.ts). Testnet only (Aevum 44005).
 *
 * The owner's powers (deploy, revoke, setAgent, setCaps, withdraw) are here for the CLI, but the agent's tools
 * (tools.ts) never expose them: the human keeps the kill switch.
 *
 * Errors are AgentError: a code and one plain line (no stack, never a key), e.g.
 *   "OverTotalCap: this book needs 1.5 tUSD8; 0.0 of the 1.5 tUSD8 limit is left"
 */
import { readFileSync } from "node:fs";
import {
  BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, formatUnits, getAddress, http, parseSignature,
  parseUnits, type Address, type Hex, type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { aevum, chequeBook, chequeRegistryAbi, REGISTRY, TUSD8, tusd8Abi } from "@chequebook/shared";

const root = new URL("../..", import.meta.url).pathname;
let artifact: { abi: any; bytecode: { object: Hex } } | null = null;
/** The compiled AgentWallet (contracts/out, from `forge build`). */
export function agentWalletArtifact() {
  artifact ??= JSON.parse(readFileSync(`${root}contracts/out/AgentWallet.sol/AgentWallet.json`, "utf8"));
  return artifact!;
}

export const DEFAULT_API = "https://countersign-api.vercel.app";
export const AEVUM_ID = 44005;

export class AgentError extends Error {
  constructor(readonly code: string, message: string) { super(`${code}: ${message}`); this.name = "AgentError"; }
}

/** 1500000n → "1.5 tUSD8"; always at least one decimal ("0.0 tUSD8"). */
export const usd = (v: bigint) => { const s = formatUnits(v, 6); return `${s.includes(".") ? s : `${s}.0`} tUSD8`; };

export type AgentConfig = {
  /** Aevum RPC, or an anvil fork of it. */
  rpcUrl?: string;
  /** Countersign API origin (no /v1). */
  apiBase?: string;
  /** The agent's own key (AGENT_PRIVATE_KEY). Never logged or returned. */
  agentKey: Hex;
  /** The AgentWallet address (AGENT_WALLET). */
  wallet: Address;
  /** Public web origin for book links. */
  webBase?: string;
};

export type PlanInfo = {
  planId: number; name: string; merchant: string; merchantId: number; active: boolean;
  amount: string; count: number; total: string; every: string; cashableFor: string;
};
export type WalletStatus = {
  wallet: Address; agent: Address; isThisAgent: boolean; revoked: boolean;
  perChequeLimit: string; totalLimit: string; committed: string; remaining: string;
  balance: string; agentGas: string; owner: Address;
};
export type PayResult = { dryRun: boolean; bookId: string | null; bookUrl: string | null; approvalTx: Hex | null; cheques: number; total: string; warnings: string[] };

const human = (sec: number) => sec % 86400 === 0 ? `${sec / 86400} day${sec === 86400 ? "" : "s"}` : sec % 3600 === 0 ? `${sec / 3600} h` : sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`;

export function createAgent(cfg: AgentConfig) {
  const rpcUrl = cfg.rpcUrl ?? aevum.rpcUrls.default.http[0];
  const api = (cfg.apiBase ?? DEFAULT_API).replace(/\/$/, "") + "/v1";
  const web = (cfg.webBase ?? "https://countersign-web.vercel.app").replace(/\/$/, "");
  const pub = createPublicClient({ chain: aevum, cacheTime: 0, transport: http(rpcUrl) }) as PublicClient;
  const wallet = getAddress(cfg.wallet);
  const abi = agentWalletArtifact().abi;
  let checked = false;

  const account = () => {
    try { return privateKeyToAccount(cfg.agentKey); } catch { throw new AgentError("BadKey", "AGENT_PRIVATE_KEY isn't a valid private key"); }
  };
  async function testnetOnly() {
    if (checked) return;
    const id = await pub.getChainId().catch(() => { throw new AgentError("RpcUnavailable", `can't reach the RPC at ${new URL(rpcUrl).host}`); });
    if (id !== AEVUM_ID) throw new AgentError("WrongChain", `refusing to run on chain ${id}: agents are testnet only (Aevum ${AEVUM_ID})`);
    checked = true;
  }
  const read = <T>(functionName: string, args: unknown[] = []) => pub.readContract({ address: wallet, abi, functionName, args }) as Promise<T>;

  async function getJson(path: string) {
    const res = await fetch(`${api}${path}`).catch(() => { throw new AgentError("ApiUnavailable", "can't reach the Countersign API"); });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new AgentError(body?.error?.code ?? `HTTP${res.status}`, body?.error?.message ?? res.statusText);
    return { body, date: res.headers.get("date") };
  }

  function planInfo(p: any): PlanInfo {
    const amount = BigInt(p.amount);
    return {
      planId: p.id, name: p.name, merchant: p.merchant?.name ?? `merchant ${p.merchantId}`, merchantId: p.merchantId, active: p.active,
      amount: usd(amount), count: p.count, total: usd(amount * BigInt(p.count)), every: human(p.interval), cashableFor: human(p.cashWindow),
    };
  }

  async function status(): Promise<WalletStatus> {
    await testnetOnly();
    const me = account().address;
    const [agent, owner, per, cap, committed, balance, gas] = await Promise.all([
      read<Address>("agent"), read<Address>("owner"), read<bigint>("perChequeCap"), read<bigint>("totalCap"), read<bigint>("committed"),
      pub.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [wallet] }) as Promise<bigint>,
      pub.getBalance({ address: me }),
    ]).catch(e => { throw e instanceof AgentError ? e : new AgentError("NotAgentWallet", `${wallet} doesn't answer as an AgentWallet on this chain`); });
    return {
      wallet, agent: getAddress(agent), owner: getAddress(owner), isThisAgent: getAddress(agent) === me, revoked: BigInt(agent) === 0n,
      perChequeLimit: usd(per), totalLimit: usd(cap), committed: usd(committed), remaining: usd(cap > committed ? cap - committed : 0n),
      balance: usd(balance), agentGas: `${formatUnits(gas, 18)} tQDAY`,
    };
  }

  return {
    wallet,
    agentAddress: () => account().address,
    status,

    /** A merchant's plans: ids from the registry, details from the public API. */
    async listPlans(merchantId?: number): Promise<PlanInfo[]> {
      await testnetOnly();
      const n = Number(await pub.readContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName: "planCount" }) as bigint);
      const ids = (await Promise.all(Array.from({ length: n }, async (_, k) => {
        const p = await pub.readContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName: "plans", args: [BigInt(k + 1)] }) as readonly [bigint, ...unknown[]];
        return merchantId === undefined || Number(p[0]) === merchantId ? k + 1 : 0;
      }))).filter(Boolean);
      const plans = await Promise.all(ids.map(id => getJson(`/plans/${id}`).then(r => planInfo(r.body)).catch(() => null)));
      return plans.filter((p): p is PlanInfo => !!p);
    },

    async getPlan(planId: number): Promise<PlanInfo> {
      await testnetOnly();
      return planInfo((await getJson(`/plans/${planId}`)).body);
    },

    async listMyBooks() {
      await testnetOnly();
      const { body } = await getJson(`/chequebooks?payer=${wallet}`);
      return (body.books as any[]).map(b => ({
        bookId: b.id, url: `${web}/book/${b.id}`, planId: b.planId, plan: b.plan?.name ?? null, merchant: b.merchant?.name ?? null,
        writtenAt: b.createdAt, cheques: (b.cheques as any[]).map(c => `${c.i + 1}: ${c.status.toLowerCase()}`).join(", "),
      }));
    },

    /**
     * Write a cheque book for a plan: approve the cheques on the wallet (where the limits are enforced), sign them with
     * the agent's key, check them as the API does (ERC-1271 through the chain), then POST /v1/chequebooks.
     */
    async payPlan(planId: number, opts: { dryRun?: boolean } = {}): Promise<PayResult> {
      await testnetOnly();
      const agent = account();
      const { body: plan, date } = await getJson(`/plans/${planId}`);
      if (!plan.active) throw new AgentError("PlanInactive", `plan ${planId} (${plan.name}) is no longer active`);
      // The API checks the start against its own clock, so use that, not this machine's.
      const startTime = BigInt(Math.floor(Date.parse(date ?? new Date().toUTCString()) / 1000));
      const terms = { amount: BigInt(plan.amount), interval: BigInt(plan.interval), count: plan.count, cashWindow: BigInt(plan.cashWindow) };
      const total = terms.amount * BigInt(terms.count);

      // The wallet enforces these on-chain; checking first says why without spending gas on a revert.
      const [onChainAgent, per, cap, committed] = await Promise.all([read<Address>("agent"), read<bigint>("perChequeCap"), read<bigint>("totalCap"), read<bigint>("committed")]);
      if (getAddress(onChainAgent) !== agent.address) {
        throw new AgentError("NotAgent", BigInt(onChainAgent) === 0n
          ? "this key isn't the wallet's agent: the owner revoked it, so it can't write cheques"
          : "this key isn't the wallet's agent: the owner handed the wallet to another key");
      }
      if (terms.amount > per) throw new AgentError("OverChequeCap", `each cheque of ${plan.name} is ${usd(terms.amount)}; the owner allows at most ${usd(per)} a cheque`);
      if (committed + total > cap) throw new AgentError("OverTotalCap", `this book needs ${usd(total)}; ${usd(cap > committed ? cap - committed : 0n)} of the ${usd(cap)} limit is left`);

      const cheques = chequeBook(BigInt(planId), terms, wallet, startTime);
      const approvals = cheques.map(c => ({ amount: terms.amount, validAfter: c.validAfter, validBefore: c.validBefore, nonce: c.nonce }));
      const sigs = await Promise.all(cheques.map(async c => {
        const signature = await agent.signTypedData(c.typedData as any);
        const { r, s, v } = parseSignature(signature);
        return { i: c.i, v: Number(v), r, s, signature };
      }));
      const body = { planId, payer: wallet, startTime: Number(startTime), cheques: sigs.map(({ i, v, r, s }) => ({ i, v, r, s })) };
      const warnings: string[] = [];
      const balance = await pub.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [wallet] }) as bigint;
      if (balance < terms.amount) warnings.push(`the wallet holds ${usd(balance)}; cheques bounce until the owner tops it up`);

      if (opts.dryRun) {
        await pub.simulateContract({ address: wallet, abi, functionName: "approveCheques", args: [approvals], account: agent }).catch(e => { throw revertError(e); });
        return { dryRun: true, bookId: null, bookUrl: null, approvalTx: null, cheques: cheques.length, total: usd(total), warnings };
      }

      const gas = await pub.getBalance({ address: agent.address });
      if (gas === 0n) throw new AgentError("NoGas", "the agent has no tQDAY for gas; the approval is one transaction (about 0.0003 tQDAY). Ask the owner to send some");
      const w = createWalletClient({ account: agent, chain: aevum, transport: http(rpcUrl) });
      const hash = await w.writeContract({ address: wallet, abi, functionName: "approveCheques", args: [approvals], type: "legacy", gas: 120_000n + 70_000n * BigInt(cheques.length) })
        .catch(e => { throw revertError(e); });
      const rc = await pub.waitForTransactionReceipt({ hash });
      if (rc.status !== "success") throw new AgentError("Reverted", `approveCheques reverted (${hash})`);

      for (const c of cheques) {
        const ok = await pub.verifyTypedData({ address: wallet, ...(c.typedData as any), signature: sigs[c.i]!.signature });
        if (!ok) throw new AgentError("BadSignature", `cheque ${c.i + 1} doesn't verify against the wallet`);
      }
      const res = await fetch(`${api}/chequebooks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
        .catch(() => { throw new AgentError("ApiUnavailable", `approved on-chain (${hash}) but couldn't reach the API to post the book`); });
      const book = await res.json().catch(() => null);
      if (!res.ok) throw new AgentError(book?.error?.code ?? `HTTP${res.status}`, `${book?.error?.message ?? res.statusText} (the approval ${hash} went through)`);
      return { dryRun: false, bookId: book.id, bookUrl: `${web}/book/${book.id}`, approvalTx: hash, cheques: cheques.length, total: usd(total), warnings: [...warnings, ...(book.warnings ?? [])] };
    },
  };
}
export type Agent = ReturnType<typeof createAgent>;

/** A revert from the wallet, as the same one-line AgentError the pre-checks give. */
export function revertError(e: unknown): AgentError {
  const r = e instanceof BaseError ? e.walk(x => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null : null;
  const name = r?.data?.errorName, args = (r?.data?.args ?? []) as bigint[];
  if (name === "OverTotalCap") return new AgentError(name, `this book would bring the total to ${usd(args[0]!)}; the limit is ${usd(args[1]!)}`);
  if (name === "OverChequeCap") return new AgentError(name, `a cheque of ${usd(args[0]!)} is over the ${usd(args[1]!)} limit per cheque`);
  if (name === "NotAgent") return new AgentError(name, "this key isn't the wallet's agent");
  if (name) return new AgentError(name, `the wallet refused: ${name}`);
  return new AgentError("ChainError", e instanceof BaseError ? e.shortMessage : String((e as Error)?.message ?? e));
}

// ───────────────────────── owner side (CLI only; never an agent tool) ─────────────────────────

export function createOwner(cfg: { rpcUrl?: string; ownerKey: Hex }) {
  const rpcUrl = cfg.rpcUrl ?? aevum.rpcUrls.default.http[0];
  const pub = createPublicClient({ chain: aevum, cacheTime: 0, transport: http(rpcUrl) });
  const owner = privateKeyToAccount(cfg.ownerKey);
  const w = createWalletClient({ account: owner, chain: aevum, transport: http(rpcUrl) });
  const { abi, bytecode } = agentWalletArtifact();
  const send = async (wallet: Address, functionName: "setCaps" | "setAgent", args: unknown[]) => {
    const hash = await w.writeContract({ address: getAddress(wallet), abi, functionName, args, type: "legacy", gas: 80_000n } as any);
    const rc = await pub.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") throw new AgentError("Reverted", `${functionName} reverted: ${hash}`);
    return hash;
  };
  const testnetOnly = async () => { const id = await pub.getChainId(); if (id !== AEVUM_ID) throw new AgentError("WrongChain", `refusing to run on chain ${id}`); };
  return {
    address: owner.address,
    async deploy(agent: Address, per: bigint, total: bigint) {
      await testnetOnly();
      if (per > total) throw new AgentError("BadLimits", "the per-cheque limit can't be more than the total limit");
      const hash = await w.deployContract({ abi, bytecode: bytecode.object, args: [TUSD8, REGISTRY, owner.address, getAddress(agent), per, total], type: "legacy", gas: 1_500_000n });
      const rc = await pub.waitForTransactionReceipt({ hash });
      return { wallet: getAddress(rc.contractAddress!), hash };
    },
    async revoke(wallet: Address) {
      await testnetOnly();
      const hash = await w.writeContract({ address: getAddress(wallet), abi, functionName: "revoke", type: "legacy", gas: 60_000n });
      await pub.waitForTransactionReceipt({ hash });
      return hash;
    },
    /** New limits. Lowering the total below what's committed blocks new books; it doesn't cancel any. */
    async setCaps(wallet: Address, per: bigint, total: bigint) {
      await testnetOnly();
      if (per > total) throw new AgentError("BadLimits", "the per-cheque limit can't be more than the total limit");
      return send(wallet, "setCaps", [per, total]);
    },
    /** A new agent key, or the old one back after a revoke. */
    async setAgent(wallet: Address, agent: Address) {
      await testnetOnly();
      return send(wallet, "setAgent", [getAddress(agent)]);
    },
  };
}

export const parseLimit = (s: string) => parseUnits(s, 6);

/**
 * Tops an AgentWallet up with tUSD8 from any testnet key that holds some (for Demo Day: Northwind's payout wallet,
 * DEMO_PAYOUT_PRIVATE_KEY). A plain ERC-20 transfer. Refuses anything but Aevum 44005 and more than the sender has.
 */
export async function fundWallet(o: { funderKey: Hex; wallet: Address; amount: bigint; rpcUrl?: string }) {
  const from = privateKeyToAccount(o.funderKey);
  const pub = createPublicClient({ chain: aevum, transport: http(o.rpcUrl) });
  const w = createWalletClient({ account: from, chain: aevum, transport: http(o.rpcUrl) });
  const id = await pub.getChainId();
  if (id !== AEVUM_ID) throw new AgentError("WrongChain", `refusing to run on chain ${id}`);
  if (o.amount <= 0n) throw new AgentError("BadAmount", "the amount must be more than 0");
  const wallet = getAddress(o.wallet);
  const bal = (a: Address) => pub.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [a] }) as Promise<bigint>;
  const has = await bal(from.address);
  if (has < o.amount) throw new AgentError("NotEnough", `${from.address} holds ${usd(has)}; can't send ${usd(o.amount)}`);
  const hash = await w.writeContract({ address: TUSD8, abi: tusd8Abi, functionName: "transfer", args: [wallet, o.amount], type: "legacy", gas: 100_000n });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new AgentError("Reverted", `transfer reverted: ${hash}`);
  return { hash, from: from.address, walletBalance: await bal(wallet), funderBalance: await bal(from.address) };
}
