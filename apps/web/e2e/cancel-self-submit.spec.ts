import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, getAddress, type Hex } from "viem";
import { chequeRegistryAbi, REGISTRY } from "@chequebook/shared";
import { injectWallet } from "./wallet.ts";

/**
 * Relayer down: the gasless cancel fails, so the payer is offered "Submit it yourself (costs gas)". That sends
 * registry.cancel(payer, nonce, v, r, s) from their own wallet as a legacy tx. The test wallet doesn't broadcast:
 * it records the transaction and returns a fake hash, and the RPC answers that hash with a successful receipt.
 */
test.setTimeout(120_000);
const BOOK = "cmx4ovevj000c08l5edjqr9cs";
const FAKE = ("0x" + "ab".repeat(32)) as Hex;

async function setUp(page: Page) {
  const me = await injectWallet(page);
  await page.addInitScript((fake: string) => {
    const w = window as any;
    const hook = () => {
      const orig = w.ethereum.request;
      w.__sent = [];
      w.ethereum.request = async (a: any) => {
        if (a.method === "eth_sendTransaction") { w.__sent.push(a.params[0]); return fake; }
        return orig(a);
      };
    };
    if (w.ethereum) hook(); else queueMicrotask(hook);
  }, FAKE);
  // The receipt for the fake hash; every other RPC call goes through.
  await page.route("https://rpc-test.qday.info/**", async r => {
    const body = r.request().postDataJSON();
    const calls = Array.isArray(body) ? body : [body];
    if (calls.some((c: any) => c.method === "eth_getTransactionReceipt" && c.params?.[0] === FAKE)) {
      const head = await (await fetch("https://rpc-test.qday.info", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }) })).json();
      const receipt = { transactionHash: FAKE, transactionIndex: "0x0", blockHash: "0x" + "cd".repeat(32), blockNumber: head.result, from: me.address.toLowerCase(), to: REGISTRY.toLowerCase(),
        cumulativeGasUsed: "0x130b0", gasUsed: "0x130b0", contractAddress: null, logs: [], logsBloom: "0x" + "00".repeat(256), status: "0x1", type: "0x0", effectiveGasPrice: "0x3b9aca00" };
      const out = calls.map((c: any) => ({ jsonrpc: "2.0", id: c.id, result: c.method === "eth_getTransactionReceipt" ? receipt : null }));
      return r.fulfill({ json: Array.isArray(body) ? out : out[0] });
    }
    return r.continue();
  });

  const res = await page.request.get(`/v1/chequebooks/${BOOK}`);
  const real = await res.json();
  const now = Date.parse(res.headers()["date"] ?? new Date().toUTCString());
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const book = { ...real, payer: me.address.toLowerCase(),
    cheques: real.cheques.slice(0, 3).map((c: any, i: number) => ({ ...c, status: "UPCOMING", cashTx: null, cashTxUrl: null, cancelTx: null, cancelTxUrl: null,
      dueAt: iso(3_600_000 + i * 120_000), expiresAt: iso(3_900_000 + i * 120_000) })) };
  await page.route(`**/v1/chequebooks/${BOOK}`, r => r.fulfill({ json: book }));
  await page.route(/\/v1\/chequebooks\/.+\/cheques\/\d+\/cancel/, r => r.fulfill({ status: 503, json: { error: { code: "RELAYER_UNAVAILABLE", message: "relayer unreachable" } } }));
  await page.goto(`/book/${BOOK}`);
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  return { me, book };
}

test("relayer unreachable: the payer submits the cancel from their own wallet", async ({ page }) => {
  const { me, book } = await setUp(page);
  await page.locator(".cb-row").nth(2).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("The service is busy. Try again shortly.")).toBeVisible();

  const box = page.getByRole("region", { name: "Submit the cancel yourself" });
  await expect(box).toContainText("We couldn't send your cancel just now.");
  await expect(box).toContainText("Costs gas");
  await box.getByRole("button", { name: "Submit it yourself (costs gas)" }).click();
  await expect(page.getByText("Cancel sent from your wallet for cheque 3.")).toBeVisible({ timeout: 30_000 });

  const sent = await page.evaluate(() => (window as any).__sent);
  expect(sent).toHaveLength(1);
  expect(getAddress(sent[0].to)).toBe(getAddress(REGISTRY));
  expect(getAddress(sent[0].from)).toBe(getAddress(me.address));
  expect(sent[0].type === undefined || sent[0].type === "0x0").toBe(true); // legacy: no EIP-1559 fields
  expect(sent[0].maxFeePerGas).toBeUndefined();
  const call = decodeFunctionData({ abi: chequeRegistryAbi, data: sent[0].data });
  expect(call.functionName).toBe("cancel");
  expect(getAddress(call.args![0] as string)).toBe(getAddress(me.address));
  expect(call.args![1]).toBe(book.cheques[2].nonce);
});

test("no offer to self-submit when the gasless cancel was only refused by the user", async ({ page }) => {
  await setUp(page);
  await page.evaluate(() => { const e = (window as any).ethereum, o = e.request; e.request = async (a: any) => { if (a.method === "eth_signTypedData_v4") throw Object.assign(new Error("no"), { code: 4001 }); return o(a); }; });
  await page.locator(".cb-row").nth(2).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Cancelled. Nothing was changed.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Submit the cancel yourself" })).toHaveCount(0);
});
