import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import type { Page, Route } from "@playwright/test";
import {
  createPublicClient, createWalletClient, encodeAbiParameters, getAddress, http, keccak256, parseEther, toHex,
  type Address, type Hex,
} from "viem";
import { aevum, chequeRegistryAbi, REGISTRY } from "@chequebook/shared";

/**
 * The merchant console end to end without a funded key or a registered merchant on Aevum.
 *
 * - The chain is a local anvil fork of Aevum (`--auto-impersonate`, Shanghai). The real registry and the real ML-DSA-65
 *   verifier run there, so every key card signature is checked on-chain exactly as on Aevum. Gas is set with
 *   anvil_setBalance: nothing is spent and nothing is sent to Aevum.
 * - The browser's RPC (rpc-test.qday.info) is routed to the fork, and the test wallet sends its transactions there.
 * - The merchant API can't see the fork, so `/v1/merchants/*` is answered here, the way the API does it: digests come
 *   from the fork's `pqDigest`, the merchant from the fork's `merchants(id)`, and the relayer's transactions are sent
 *   to the fork. Everything else under /v1 (config, public plan pages) is the live API.
 */

const AEVUM_RPC = aevum.rpcUrls.default.http[0];
const ZERO = "0x0000000000000000000000000000000000000000";
/** Any address works with --auto-impersonate; this one stands in for the API's relayer. */
const RELAYER = getAddress("0x0000000000000000000000000000000000000e2e");

const freePort = () => new Promise<number>((res, rej) => {
  const s = createServer(); s.unref(); s.on("error", rej);
  s.listen(0, () => { const { port } = s.address() as { port: number }; s.close(() => res(port)); });
});

export type Fork = { url: string; proc: ChildProcess; rpc: (method: string, params?: unknown[]) => Promise<any>; stop: () => void };

export async function startFork(): Promise<Fork> {
  const port = await freePort();
  const proc = spawn("anvil", ["--port", String(port), "--chain-id", "44005", "--hardfork", "shanghai", "--auto-impersonate", "--silent",
    "--fork-url", process.env.FORK_RPC ?? AEVUM_RPC], { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}`;
  const rpc = async (method: string, params: unknown[] = []) => {
    const j: any = await (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    if (j.error) throw new Error(`${method}: ${j.error.message}`);
    return j.result;
  };
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try { await rpc("eth_chainId"); return { url, proc, rpc, stop: () => proc.kill() }; } catch { await new Promise(r => setTimeout(r, 250)); }
  }
  proc.kill();
  throw new Error("anvil did not start in 90 s (is foundry installed?)");
}

/** Every browser request to the Aevum RPC goes to the fork instead. */
export async function routeChainToFork(page: Page, fork: Fork) {
  await page.route(`${AEVUM_RPC}**`, async route => {
    const r = await fetch(fork.url, { method: "POST", headers: { "content-type": "application/json" }, body: route.request().postData() ?? "" });
    await route.fulfill({ status: r.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: await r.text() });
  });
}

type Delivery = { id: string; eventId: string; type: string; url: string; attempt: number; status: number | null; ok: boolean; error: string | null; nextAttemptAt: string | null; deliveredAt: string | null; createdAt: string };

/** Stands in for the merchant API, against the fork. `calls` records each request's path and body. */
export class FakeMerchantApi {
  readonly calls: { method: string; path: string; body: any }[] = [];
  name = "";
  webhook: { url: string | null; secret: string | null } = { url: null, secret: null };
  domain: string | null = null;
  deliveries: Delivery[] = [];
  sealTx: Hex | null = null;
  /** ML-DSA-65 public keys by keccak hash: the API keeps them from prepare-register and rotate. */
  private keys = new Map<string, Hex>();
  private pub; private relayer;
  /** Only this run's events: the fork's head when the fake was made. */
  fromBlock = 0n;

  constructor(private fork: Fork, readonly admin: Address) {
    const transport = http(fork.url);
    this.pub = createPublicClient({ chain: aevum, transport, cacheTime: 0 });
    this.relayer = createWalletClient({ chain: aevum, transport, account: RELAYER });
  }

  private read = <T>(functionName: string, args: unknown[] = []) =>
    this.pub.readContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName, args } as any) as Promise<T>;

  async merchantId() { return Number(await this.read<bigint>("merchantIdOf", [this.admin])); }
  async chainMerchant(id: number) {
    const [admin, pqKeyHash, payout, pendingPayout, pendingAt, pqNonce] = await this.read<readonly [Address, Hex, Address, Address, bigint, bigint, Hex]>("merchants", [BigInt(id)]);
    return { admin, pqKeyHash, payout, pendingPayout, pendingAt, pqNonce };
  }
  private async deadline() { return (await this.pub.getBlock()).timestamp + 600n; }
  private async digest(action: string, id: number, paramsHash: Hex, nonce: bigint, deadline: bigint) {
    const a = await this.read<Hex>(action);
    return this.read<Hex>("pqDigest", [a, BigInt(id), paramsHash, nonce, deadline]);
  }

  async me() {
    const id = await this.merchantId();
    if (!id) return null;
    const m = await this.chainMerchant(id);
    return {
      id, name: this.name, domain: this.domain, domainVerified: false,
      payout: m.payout.toLowerCase(), payoutUrl: `${aevum.blockExplorers.default.url}/address/${m.payout}`,
      pqSealed: true, pqKeyHash: m.pqKeyHash, sealTx: this.sealTx, sealTxUrl: null,
      pendingChange: m.pendingPayout === ZERO ? null : { newPayout: m.pendingPayout.toLowerCase(), activeAt: new Date(Number(m.pendingAt) * 1000).toISOString() },
      admin: this.admin.toLowerCase(), webhook: { url: this.webhook.url, configured: !!this.webhook.secret },
    };
  }

  /** Plans as the indexer builds them: PlanCreated on the fork (the name is only in the event), `active` from storage. */
  async plans() {
    const id = await this.merchantId();
    const logs = await this.pub.getContractEvents({ address: REGISTRY, abi: chequeRegistryAbi, eventName: "PlanCreated", args: { merchantId: BigInt(id) }, fromBlock: this.fromBlock } as any) as any[];
    return Promise.all(logs.map(async l => {
      const a = l.args, planId = Number(a.planId);
      const [, , , , , active] = await this.read<readonly [bigint, bigint, bigint, number, bigint, boolean]>("plans", [BigInt(planId)]);
      return { id: planId, merchantId: id, name: a.name, amount: a.amount.toString(), amountDisplay: (Number(a.amount) / 1e6).toFixed(2), interval: Number(a.interval), count: Number(a.count), cashWindow: Number(a.cashWindow), active, createTx: l.transactionHash };
    }));
  }

  /** The relayer submits; a revert is the API's CHAIN_REVERT. */
  private async relay(functionName: string, args: unknown[]) {
    await this.fork.rpc("anvil_setBalance", [RELAYER, toHex(parseEther("10"))]);
    const hash = await this.relayer.writeContract({ address: REGISTRY, abi: chequeRegistryAbi, functionName, args, type: "legacy", gas: 12_000_000n } as any);
    const rc = await this.pub.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") throw Object.assign(new Error(`${functionName} reverted`), { code: "CHAIN_REVERT" });
    return { relayerTx: { hash, explorerUrl: `${aevum.blockExplorers.default.url}/tx/${hash}` } };
  }

  private async handle(method: string, path: string, body: any): Promise<{ status?: number; json?: unknown; csv?: string }> {
    const err = (status: number, code: string, message: string) => ({ status, json: { error: { code, message } } });
    if (path === "/merchants/prepare-register") {
      const pk = body.pqPublicKey as Hex, keyHash = keccak256(pk);
      this.keys.set(keyHash, pk); this.name = body.name;
      const deadline = await this.deadline();
      const params = keccak256(encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "bytes32" }], [this.admin, getAddress(body.payout), keyHash]));
      return { json: { digest: await this.digest("REGISTER", 0, params, 0n, deadline), deadline: deadline.toString(), pqKeyHash: keyHash, merchantId: 0, pqNonce: 0 } };
    }
    const id = await this.merchantId();
    if (!id) return err(403, "NOT_MERCHANT", "this wallet hasn't registered a merchant");
    const m = await this.chainMerchant(id);
    const pk = this.keys.get(m.pqKeyHash)!;
    switch (`${method} ${path.replace(/\?.*$/, "")}`) {
      case "GET /merchants/me": return { json: await this.me() };
      case "GET /merchants/me/plans": return { json: { plans: await this.plans() } };
      case "GET /merchants/me/chequebooks": return { json: { books: [] } };
      case "GET /merchants/me/deliveries": return { json: { deliveries: this.deliveries } };
      case "POST /merchants/me/name": this.name = body.name; return { json: { id, name: body.name } };
      case "POST /merchants/me/pq/prepare": {
        const deadline = await this.deadline();
        let params: Hex;
        if (body.action === "SCHEDULE_PAYOUT") params = keccak256(encodeAbiParameters([{ type: "address" }], [getAddress(body.params.newPayout)]));
        else if (body.action === "CANCEL_PAYOUT_CHANGE") {
          if (m.pendingPayout === ZERO) return err(409, "NO_PENDING_CHANGE", "no payout change is pending");
          params = keccak256("0x");
        } else {
          this.keys.set(keccak256(body.params.newPqPublicKey), body.params.newPqPublicKey);
          params = keccak256(encodeAbiParameters([{ type: "bytes32" }], [keccak256(body.params.newPqPublicKey)]));
        }
        return { json: { action: body.action, merchantId: id, digest: await this.digest(body.action, id, params, m.pqNonce, deadline), pqNonce: m.pqNonce.toString(), deadline: deadline.toString(), paramsHash: params } };
      }
      case "POST /merchants/me/payout-change":
        return { json: { ...await this.relay("schedulePayoutChange", [BigInt(id), getAddress(body.newPayout), pk, BigInt(body.deadline), body.pqSig]), newPayout: body.newPayout.toLowerCase() } };
      case "POST /merchants/me/payout-change/cancel":
        return { json: await this.relay("cancelPayoutChange", [BigInt(id), pk, BigInt(body.deadline), body.pqSig]) };
      case "POST /merchants/me/pq/rotate":
        return { json: await this.relay("rotatePQKey", [BigInt(id), pk, body.newPqPublicKey, BigInt(body.deadline), body.sigOld, body.sigNew]) };
      case "PUT /merchants/me/webhook": {
        const secret = `whsec_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex")}`;
        this.webhook = { url: body.url, secret };
        return { json: { url: body.url, secret } };
      }
      case "POST /merchants/me/webhook/test": {
        if (!this.webhook.url) return err(409, "CONFLICT", "no webhook URL configured");
        const now = new Date().toISOString();
        this.deliveries.unshift({ id: `d${this.deliveries.length + 1}`, eventId: `ping_${Date.now()}`, type: "ping", url: this.webhook.url, attempt: 1, status: 200, ok: true, error: null, nextAttemptAt: null, deliveredAt: now, createdAt: now });
        return { json: { ok: true, status: 200, error: null } };
      }
      case "POST /merchants/me/domain": {
        this.domain = body.domain.toLowerCase();
        return { json: { domain: this.domain, txtName: `_chequebook.${this.domain}`, txtValue: `chequebook-verify=${this.admin.toLowerCase()}`, domainHash: keccak256(toHex(this.domain!)) } };
      }
      case "POST /merchants/me/domain/verify":
        return err(400, "DNS_RECORD_NOT_FOUND", `no TXT "chequebook-verify=${this.admin.toLowerCase()}" at _chequebook.${this.domain} (found: none); DNS changes can take a few minutes`);
      case "GET /merchants/me/events.csv":
        return { csv: "block_number,tx_hash,log_index,event,plan_id,payer,cheque_index,amount,amount_display,payout,detail,indexed_at,explorer_url\r\n" };
    }
    return err(404, "NOT_FOUND", `fake API has no ${method} ${path}`);
  }

  async install(page: Page) {
    this.fromBlock = await this.pub.getBlockNumber();
    await page.route(/\/v1\/demo\/nudge$/, r => r.fulfill({ json: { ok: true } }));
    await page.route(/\/v1\/merchants\/(me|prepare-register)/, async (route: Route) => {
      const req = route.request(), url = new URL(req.url());
      const path = url.pathname.replace(/^\/v1/, "") + url.search;
      const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
      this.calls.push({ method: req.method(), path, body });
      try {
        const r = await this.handle(req.method(), path, body);
        if (r.csv !== undefined) return route.fulfill({ status: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="chequebook-events.csv"' }, body: r.csv });
        return route.fulfill({ status: r.status ?? 200, json: r.json });
      } catch (e: any) {
        console.error(`fake API ${req.method()} ${path}: ${e.shortMessage ?? e.message}`);
        return route.fulfill({ status: 502, json: { error: { code: e.code ?? "INTERNAL", message: String(e.shortMessage ?? e.message) } } });
      }
    });
  }
}
