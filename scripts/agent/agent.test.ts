/**
 * The agent's MCP tools on a local anvil fork of Aevum: a freshly deployed AgentWallet, keys funded by anvil, and a
 * local stand-in for the Countersign API that checks each posted cheque against the wallet on the fork (ERC-1271), as
 * the API does. Nothing is sent to Aevum. Needs foundry (`anvil`) and `forge build` (contracts/out).
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createPublicClient, http, keccak256, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aevum } from "@chequebook/shared";
import { buildServer } from "../agent-mcp.ts";
import { deployForkWallet, fundGas, setTusd8, startAnvil, startForkApi, type Anvil } from "./fork.ts";
import { createAgent, fundWallet, parseLimit } from "./lib.ts";

let anvil: Anvil, api: Awaited<ReturnType<typeof startForkApi>>, apiBase: string;
const posted = () => api.posted;

/** A wallet for a fresh agent, deployed on the fork by a fresh owner, and an MCP client connected to its tools. */
async function setup(per: string, total: string, balance = "2") {
  const { owner, agentKey, agentAddress: agentAddr, wallet } = await deployForkWallet(anvil, per, total, balance);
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

beforeAll(async () => { anvil = await startAnvil(true); api = await startForkApi(anvil); apiBase = api.base; }, 120_000);
afterAll(() => { api?.close(); anvil?.stop(); });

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
    expect(posted().at(-1)).toMatchObject({ id: paid.bookId, planId: 1, payer: wallet.toLowerCase() }); // verified via ERC-1271 on the fork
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

  it("the owner raises the limit and restores a revoked agent; the agent pays again", async () => {
    const { call, owner, wallet, agentAddr } = await setup("0.5", "1.5");
    expect((await call("pay_plan", { planId: 1 })).isError).toBe(false); // 1.5 of 1.5
    expect((await call("pay_plan", { planId: 1, dryRun: true })).text).toMatch(/^OverTotalCap/);
    await owner.setCaps(wallet, parseLimit("0.5"), parseLimit("3"));
    expect((await call("wallet_status")).json()).toMatchObject({ totalLimit: "3.0 tUSD8", remaining: "1.5 tUSD8" });
    await owner.revoke(wallet);
    expect((await call("pay_plan", { planId: 1, dryRun: true })).text).toMatch(/^NotAgent/);
    await owner.setAgent(wallet, agentAddr);
    expect((await call("pay_plan", { planId: 1, dryRun: true })).isError).toBe(false);
    await expect(owner.setCaps(wallet, parseLimit("2"), parseLimit("1"))).rejects.toThrow("BadLimits");
  }, 90_000);

  it("fund sends tUSD8 from a funder key to the wallet, and refuses more than the funder holds", async () => {
    const { call, wallet } = await setup("0.5", "1.5", "0");
    const funderKey = generatePrivateKey(), funder = privateKeyToAccount(funderKey).address;
    await fundGas(anvil, funder); await setTusd8(anvil, funder, parseLimit("1.5"));
    const r = await fundWallet({ funderKey, wallet, amount: parseLimit("1"), rpcUrl: anvil.url });
    expect([r.walletBalance, r.funderBalance]).toEqual([parseLimit("1"), parseLimit("0.5")]);
    expect((await call("wallet_status")).json()).toMatchObject({ balance: "1.0 tUSD8" });
    await expect(fundWallet({ funderKey, wallet, amount: parseLimit("0.6"), rpcUrl: anvil.url })).rejects.toThrow("NotEnough");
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
  } finally { local.stop(); }
}, 60_000);
