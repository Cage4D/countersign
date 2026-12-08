/**
 * A local anvil fork of Aevum with a fresh, funded AgentWallet, and a stand-in for the Countersign API that can see
 * the fork. Used by the agent tests and by `agent-demo --fork`. Nothing is sent to Aevum: keys are generated and funded
 * by anvil, tUSD8 is written into the fork's storage.
 *
 * The stand-in answers what the agent's tools call:
 *  - GET /v1/plans/:id      the live API's plan (read-only, for names), else the plan from the fork's registry
 *  - POST /v1/chequebooks   checks every cheque against the wallet on the fork (ERC-1271), as the API does
 *  - GET /v1/chequebooks    the books posted here
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createServer as netServer } from "node:net";
import { createPublicClient, http, keccak256, parseEther, toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { aevum, chequeBook, chequeRegistryAbi, REGISTRY, TUSD8 } from "@chequebook/shared";
import { createOwner, DEFAULT_API, parseLimit } from "./lib.ts";

const freePort = () => new Promise<number>((res, rej) => {
  const s = netServer(); s.unref(); s.on("error", rej);
  s.listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => res(port)); });
});

export type Anvil = { url: string; proc: ChildProcess; rpc: (method: string, params?: unknown[]) => Promise<any>; stop: () => void };

/** anvil on a free port: a fork of Aevum (chain 44005), or a plain local chain (31337). */
export async function startAnvil(fork = true): Promise<Anvil> {
  const port = await freePort();
  const args = ["--port", String(port), "--hardfork", "shanghai", "--silent", "--chain-id", fork ? "44005" : "31337"];
  if (fork) args.push("--fork-url", process.env.FORK_RPC ?? aevum.rpcUrls.default.http[0]);
  const proc = spawn("anvil", args, { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  const rpc = async (method: string, params: unknown[] = []) => {
    const j: any = await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (j.error) throw new Error(`${method}: ${j.error.message}`);
    return j.result;
  };
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    try { await rpc("eth_chainId"); return { url, proc, rpc, stop: () => proc.kill() }; } catch { await new Promise(r => setTimeout(r, 250)); }
  }
  proc.kill();
  throw new Error("anvil didn't start in 90 s (is foundry installed?)");
}

/** tUSD8 is FiatToken v2.2: balances live at mapping slot 11. */
export const setTusd8 = (a: Anvil, addr: Address, amount: bigint) =>
  a.rpc("anvil_setStorageAt", [TUSD8, keccak256(`0x${addr.slice(2).toLowerCase().padStart(64, "0")}${(11).toString(16).padStart(64, "0")}` as Hex), toHex(amount, { size: 32 })]);
export const fundGas = (a: Anvil, addr: Address) => a.rpc("anvil_setBalance", [addr, toHex(parseEther("10"))]);

export type Posted = { id: string; planId: number; payer: string; createdAt: string };

export async function startForkApi(a: Anvil, opts: { liveNames?: boolean } = {}) {
  const pub = createPublicClient({ chain: aevum, transport: http(a.url) });
  const posted: Posted[] = [];
  const chainPlan = async (id: number) => {
    const [merchantId, amount, interval, count, cashWindow, active] = await pub.readContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName: "plans", args: [BigInt(id)] }) as readonly [bigint, bigint, bigint, number, bigint, boolean];
    if (!merchantId) return null;
    return { id, merchantId: Number(merchantId), name: `Plan ${id}`, amount: amount.toString(), interval: Number(interval), count: Number(count), cashWindow: Number(cashWindow), active, merchant: { id: Number(merchantId), name: `Merchant ${merchantId}` } };
  };
  const plan = async (id: number) => {
    const p = await chainPlan(id);
    if (!p || !opts.liveNames) return p;
    // Names and merchant from the live API (read-only); amounts and state from the fork.
    const live = await fetch(`${DEFAULT_API}/v1/plans/${id}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    return live ? { ...p, name: live.name, merchant: live.merchant } : p;
  };
  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x"), date = new Date(Number((await pub.getBlock()).timestamp) * 1000).toUTCString();
    const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json", date }); res.end(JSON.stringify(json)); };
    try {
      const m = url.pathname.match(/^\/v1\/plans\/(\d+)$/);
      if (req.method === "GET" && m) {
        const p = await plan(Number(m[1]));
        return p ? send(200, p) : send(404, { error: { code: "PLAN_NOT_FOUND", message: `no plan ${m[1]}` } });
      }
      if (req.method === "GET" && url.pathname === "/v1/chequebooks") {
        const payer = url.searchParams.get("payer")?.toLowerCase();
        return send(200, { books: await Promise.all(posted.filter(b => b.payer === payer).map(async b => ({ ...b, plan: await plan(b.planId), cheques: [] }))) });
      }
      if (req.method === "POST" && url.pathname === "/v1/chequebooks") {
        let raw = ""; for await (const c of req) raw += c;
        const b = JSON.parse(raw), p = await chainPlan(b.planId);
        if (!p) return send(404, { error: { code: "PLAN_NOT_FOUND", message: `no plan ${b.planId}` } });
        const book = chequeBook(BigInt(b.planId), { amount: BigInt(p.amount), interval: BigInt(p.interval), count: p.count, cashWindow: BigInt(p.cashWindow) }, b.payer, BigInt(b.startTime));
        for (const c of book) {
          const s = b.cheques[c.i];
          const signature = `${s.r}${s.s.slice(2)}${s.v.toString(16).padStart(2, "0")}` as Hex;
          if (!(await pub.verifyTypedData({ address: b.payer, ...(c.typedData as any), signature }))) return send(400, { error: { code: "INVALID_SIGNATURE", message: `cheque ${c.i} doesn't verify against ${b.payer}` } });
        }
        const id = `fork-book-${posted.length + 1}`;
        posted.push({ id, planId: b.planId, payer: b.payer.toLowerCase(), createdAt: date });
        return send(201, { id, warnings: [] });
      }
      send(404, { error: { code: "NOT_FOUND", message: `${req.method} ${url.pathname}` } });
    } catch (e) { send(500, { error: { code: "INTERNAL", message: String((e as Error).message).split("\n")[0] } }); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, posted, close: () => server.close() };
}

/** A fresh owner and agent (anvil-funded), and an AgentWallet with these limits, holding `balance` tUSD8. */
export async function deployForkWallet(a: Anvil, per: string, total: string, balance = "2") {
  const ownerKey = generatePrivateKey(), agentKey = generatePrivateKey();
  const owner = createOwner({ ownerKey, rpcUrl: a.url });
  const agentAddress = privateKeyToAccount(agentKey).address;
  await fundGas(a, owner.address); await fundGas(a, agentAddress);
  const { wallet } = await owner.deploy(agentAddress, parseLimit(per), parseLimit(total));
  await setTusd8(a, wallet, parseLimit(balance));
  return { owner, ownerKey, agentKey, agentAddress, wallet };
}
