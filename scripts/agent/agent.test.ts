/**
 * The agent's MCP tools on a local anvil fork of Aevum: a freshly deployed AgentWallet, keys funded by anvil, and a
 * local stand-in for the Countersign API that checks each posted cheque against the wallet on the fork (ERC-1271), as
 * the API does. Nothing is sent to Aevum. Needs foundry (`anvil`) and `forge build` (contracts/out).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { createServer as netServer } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createPublicClient, http, keccak256, parseEther, toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aevum, chequeBook, chequeRegistryAbi, REGISTRY, TUSD8 } from "@chequebook/shared";
import { buildServer } from "../agent-mcp.ts";
import { createAgent, createOwner, parseLimit } from "./lib.ts";

const freePort = () => new Promise<number>((res, rej) => {
  const s = netServer(); s.unref(); s.on("error", rej);
  s.listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => res(port)); });
});
async function startAnvil(fork: boolean) {
  const port = await freePort();
  const args = ["--port", String(port), "--hardfork", "shanghai", "--silent", "--chain-id", fork ? "44005" : "31337"];
  if (fork) args.push("--fork-url", process.env.FORK_RPC ?? "https://rpc-test.qday.info");
  const proc = spawn("anvil", args, { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    try { if ((await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' })).ok) return { url, proc }; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  proc.kill(); throw new Error("anvil didn't start");
}

let anvil: { url: string; proc: ChildProcess }, api: Server, apiBase: string;
const rpc = async (method: string, params: unknown[]) => {
  const j: any = await (await fetch(anvil.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
  if (j.error) throw new Error(j.error.message); return j.result;
};
const setTusd8 = (addr: Address, amount: bigint) =>
  rpc("anvil_setStorageAt", [TUSD8, keccak256(`0x${addr.slice(2).toLowerCase().padStart(64, "0")}${(11).toString(16).padStart(64, "0")}` as Hex), toHex(amount, { size: 32 })]);
const fund = (addr: Address) => rpc("anvil_setBalance", [addr, toHex(parseEther("10"))]);

/** The API's part, against the fork: plans from the registry, and POST /chequebooks verified through ERC-1271. */
const posted: { id: string; planId: number; payer: string }[] = [];
async function startApi(): Promise<Server> {
  const pub = createPublicClient({ chain: aevum, transport: http(anvil.url) });
  const s = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x"), date = new Date(Number((await pub.getBlock()).timestamp) * 1000).toUTCString();
    const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json", date }); res.end(JSON.stringify(json)); };
    const plan = async (id: number) => {
      const [merchantId, amount, interval, count, cashWindow, active] = await pub.readContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName: "plans", args: [BigInt(id)] }) as readonly [bigint, bigint, bigint, number, bigint, boolean];
      return { id, merchantId: Number(merchantId), name: `Plan ${id}`, amount: amount.toString(), interval: Number(interval), count: Number(count), cashWindow: Number(cashWindow), active, merchant: { id: Number(merchantId), name: `Merchant ${merchantId}` } };
    };
    const m = url.pathname.match(/^\/v1\/plans\/(\d+)$/);
    if (req.method === "GET" && m) {
      const p = await plan(Number(m[1]));
      return p.merchantId ? send(200, p) : send(404, { error: { code: "PLAN_NOT_FOUND", message: `no plan ${m[1]}` } });
    }
    if (req.method === "GET" && url.pathname === "/v1/chequebooks") return send(200, { books: posted.filter(b => b.payer === url.searchParams.get("payer")?.toLowerCase()).map(b => ({ ...b, createdAt: date, cheques: [] })) });
    if (req.method === "POST" && url.pathname === "/v1/chequebooks") {
      let raw = ""; for await (const c of req) raw += c;
      const b = JSON.parse(raw), p = await plan(b.planId);
      const book = chequeBook(BigInt(b.planId), { amount: BigInt(p.amount), interval: BigInt(p.interval), count: p.count, cashWindow: BigInt(p.cashWindow) }, b.payer, BigInt(b.startTime));
      for (const c of book) {
        const sig = b.cheques[c.i];
        const signature = `${sig.r}${sig.s.slice(2)}${sig.v.toString(16).padStart(2, "0")}` as Hex;
        if (!(await pub.verifyTypedData({ address: b.payer, ...(c.typedData as any), signature }))) return send(400, { error: { code: "INVALID_SIGNATURE", message: `cheque ${c.i} doesn't verify` } });
      }
      const id = `book${posted.length + 1}`; posted.push({ id, planId: b.planId, payer: b.payer.toLowerCase() });
      return send(201, { id, warnings: [] });
    }
    send(404, { error: { code: "NOT_FOUND", message: req.url } });
  });
  await new Promise<void>(r => s.listen(0, "127.0.0.1", r));
  apiBase = `http://127.0.0.1:${(s.address() as { port: number }).port}`;
  return s;
}

/** A wallet for a fresh agent, deployed on the fork by a fresh owner, and an MCP client connected to its tools. */
async function setup(per: string, total: string, balance = "2") {
  const ownerKey = generatePrivateKey(), agentKey = generatePrivateKey();
  const owner = createOwner({ ownerKey, rpcUrl: anvil.url });
  const agentAddr = privateKeyToAccount(agentKey).address;
  await fund(owner.address); await fund(agentAddr);
  const { wallet } = await owner.deploy(agentAddr, parseLimit(per), parseLimit(total));
  await setTusd8(wallet, parseLimit(balance));
  const agent = createAgent({ agentKey, wallet, rpcUrl: anvil.url, apiBase, webBase: "https://web.test" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([buildServer(agent).connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    return { text: r.content[0]!.text, isError: !!r.isError, json: () => JSON.parse(r.content[0]!.text) };
  };
  return { owner, wallet, agentAddr, agentKey, call, client };
}

beforeAll(async () => { anvil = await startAnvil(true); api = await startApi(); }, 120_000);
afterAll(() => { api?.close(); anvil?.proc.kill(); });

describe("agent MCP tools on an Aevum fork", () => {
  it("exposes the agent's five tools and none of the owner's", async () => {
    const { client } = await setup("0.5", "1.5");
    const names = (await client.listTools()).tools.map(t => t.name).sort();
    expect(names).toEqual(["get_plan", "list_my_books", "list_plans", "pay_plan", "wallet_status"]);
    for (const owner of ["revoke", "setAgent", "setCaps", "withdraw", "set_caps", "set_agent"]) expect(names).not.toContain(owner);
  }, 60_000);

  it("wallet_status reports the limits, what's committed and left, the balance and the agent's gas", async () => {
    const { call, wallet, agentAddr } = await setup("0.5", "1.5", "2");
    const r = await call("wallet_status");
    expect(r.isError).toBe(false);
    expect(r.json()).toMatchObject({
      wallet, agent: agentAddr, isThisAgent: true, revoked: false,
      perChequeLimit: "0.5 tUSD8", totalLimit: "1.5 tUSD8", committed: "0.0 tUSD8", remaining: "1.5 tUSD8", balance: "2.0 tUSD8", agentGas: "10 tQDAY",
    });
  }, 60_000);

  it("pay_plan writes a book within the limits, then a second book over the total limit is refused with the reason", async () => {
    const { call, wallet } = await setup("0.5", "1.5");
    const r = await call("pay_plan", { planId: 1 });
    expect(r.isError, r.text).toBe(false);
    const paid = r.json();
    expect(paid).toMatchObject({ dryRun: false, cheques: 3, total: "1.5 tUSD8", bookUrl: `https://web.test/book/${paid.bookId}` });
    expect(paid.approvalTx).toMatch(/^0x[0-9a-f]{64}$/);
    expect(posted.at(-1)).toMatchObject({ id: paid.bookId, planId: 1, payer: wallet.toLowerCase() }); // verified via ERC-1271 on the fork
    expect((await call("wallet_status")).json()).toMatchObject({ committed: "1.5 tUSD8", remaining: "0.0 tUSD8" });
    expect((await call("list_my_books")).json()).toEqual([expect.objectContaining({ bookId: paid.bookId, url: `https://web.test/book/${paid.bookId}` })]);

    const over = await call("pay_plan", { planId: 2 });
    expect(over).toMatchObject({ isError: true, text: "OverTotalCap: this book needs 1.5 tUSD8; 0.0 tUSD8 of the 1.5 tUSD8 limit is left" });
  }, 90_000);

  it("a plan whose cheques are over the per-cheque limit is refused", async () => {
    const { call } = await setup("0.25", "5");
    const r = await call("pay_plan", { planId: 1 });
    expect(r).toMatchObject({ isError: true, text: "OverChequeCap: each cheque of Plan 1 is 0.5 tUSD8; the owner allows at most 0.25 tUSD8 a cheque" });
    expect((await call("wallet_status")).json()).toMatchObject({ committed: "0.0 tUSD8" });
  }, 60_000);

  it("the wallet itself refuses a book over a limit, and says so the same way", async () => {
    // Straight to the contract, past the tool's own check: the on-chain revert comes back as the same kind of line.
    const { agentKey, wallet } = await setup("0.5", "1.0");
    const agent = createAgent({ agentKey, wallet, rpcUrl: anvil.url, apiBase });
    const { revertError, agentWalletArtifact } = await import("./lib.ts");
    const pub = createPublicClient({ chain: aevum, transport: http(anvil.url) });
    const q = (n: number) => ({ amount: parseLimit("0.5"), validAfter: 0n, validBefore: 2n ** 40n, nonce: keccak256(toHex(`n${n}`)) });
    const e = await pub.simulateContract({ address: wallet, abi: agentWalletArtifact().abi, functionName: "approveCheques", args: [[q(1), q(2), q(3)]], account: privateKeyToAccount(agentKey) }).catch(x => x);
    expect(revertError(e).message).toBe("OverTotalCap: this book would bring the total to 1.5 tUSD8; the limit is 1.0 tUSD8");
    expect(agent.wallet).toBe(wallet);
  }, 60_000);

  it("after the owner revokes, pay_plan says the key isn't the wallet's agent", async () => {
    const { call, owner, wallet } = await setup("0.5", "1.5");
    await owner.revoke(wallet);
    const r = await call("pay_plan", { planId: 1 });
    expect(r).toMatchObject({ isError: true, text: "NotAgent: this key isn't the wallet's agent: the owner revoked it, so it can't write cheques" });
    expect((await call("wallet_status")).json()).toMatchObject({ revoked: true, isThisAgent: false });
  }, 60_000);

  it("errors are one line for the model: no stack, no key", async () => {
    const { call, agentKey } = await setup("0.5", "1.5");
    for (const r of [await call("pay_plan", { planId: 999 }), await call("pay_plan", { planId: "one" }), await call("get_plan", { planId: 999 })]) {
      expect(r.isError).toBe(true);
      expect(r.text).not.toMatch(/\n\s+at /);
      expect(r.text).not.toContain(agentKey.slice(2));
    }
  }, 60_000);
});

it("refuses any chain but Aevum 44005", async () => {
  const local = await startAnvil(false);
  try {
    const agent = createAgent({ agentKey: generatePrivateKey(), wallet: "0x0000000000000000000000000000000000000001", rpcUrl: local.url, apiBase: "http://127.0.0.1:9" });
    await expect(agent.status()).rejects.toThrow("WrongChain: refusing to run on chain 31337: agents are testnet only (Aevum 44005)");
  } finally { local.proc.kill(); }
}, 60_000);
