import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Address, Hex, TypedDataDefinition } from "viem";

const AEVUM_RPC = "https://rpc-test.qday.info";

/** uint/int fields arrive as decimal strings in the JSON the dapp sends; viem wants bigints. */
function reviveTyped(json: string): TypedDataDefinition {
  const d = JSON.parse(json) as { types: Record<string, { name: string; type: string }[]>; primaryType: string; domain: Record<string, unknown>; message: Record<string, unknown> };
  const { EIP712Domain: _, ...types } = d.types;
  const fix = (type: string, v: unknown): unknown => {
    if (/^u?int\d*$/.test(type)) return BigInt(v as string);
    const fields = types[type];
    if (fields && v && typeof v === "object") return Object.fromEntries(fields.map(f => [f.name, fix(f.type, (v as Record<string, unknown>)[f.name])]));
    return v;
  };
  const domain = { ...d.domain, ...(d.domain.chainId !== undefined ? { chainId: Number(d.domain.chainId) } : {}) };
  return { types, primaryType: d.primaryType, domain, message: fix(d.primaryType, d.message) } as unknown as TypedDataDefinition;
}

/**
 * A minimal EIP-1193 wallet for e2e: a fresh viem local account (or E2E_PAYER_KEY) that signs in Node.
 * Reads go to the Aevum RPC. It can sign typed data and messages; it never sends transactions.
 * With `fork` (a local anvil fork started with --auto-impersonate, see merchant-fork.ts), reads go there instead and
 * transactions are sent there, never to Aevum.
 */
export async function injectWallet(page: Page, key: Hex = (process.env.E2E_PAYER_KEY as Hex) ?? generatePrivateKey(), opts: { fork?: string; impersonate?: Address } = {}) {
  // `impersonate` (fork only, anvil --auto-impersonate): the page sees that address and its transactions are sent
  // from it on the fork. Nothing is signed for it, so SIWE and typed data still come from `key`.
  if (opts.impersonate && !opts.fork) throw new Error("impersonate needs a fork");
  const account = privateKeyToAccount(key);
  const address = opts.impersonate ?? account.address;
  const RPC = opts.fork ?? AEVUM_RPC;
  await page.exposeFunction("__cbSignTyped", (json: string) => account.signTypedData(reviveTyped(json)));
  await page.exposeFunction("__cbSignMessage", (msg: Hex) => account.signMessage({ message: { raw: msg } }));
  await page.exposeFunction("__cbRpc", async (method: string, params: unknown[]) => {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then(x => x.json());
    if (r.error) throw new Error(r.error.message);
    return r.result;
  });
  await page.addInitScript(({ address, fork }: { address: string; fork: boolean }) => {
    const w = window as unknown as Record<string, any>;
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    w.ethereum = {
      isMetaMask: false,
      on: (e: string, f: (...a: unknown[]) => void) => { (listeners[e] ??= []).push(f); },
      removeListener: (e: string, f: (...a: unknown[]) => void) => { listeners[e] = (listeners[e] ?? []).filter(x => x !== f); },
      request: async ({ method, params = [] }: { method: string; params?: any[] }) => {
        switch (method) {
          case "eth_requestAccounts": case "eth_accounts": return [address];
          case "eth_chainId": return "0xabe5";
          case "net_version": return "44005";
          case "wallet_switchEthereumChain": case "wallet_addEthereumChain": return null;
          case "wallet_requestPermissions": case "wallet_getPermissions": return [{ parentCapability: "eth_accounts" }];
          case "eth_signTypedData_v4": return w.__cbSignTyped(typeof params[1] === "string" ? params[1] : JSON.stringify(params[1]));
          case "personal_sign": return w.__cbSignMessage(params[0]);
          case "eth_sendTransaction":
            if (!fork) throw Object.assign(new Error("e2e wallet doesn't send transactions"), { code: 4200 });
            return w.__cbRpc(method, params);
          default: return w.__cbRpc(method, params);
        }
      },
    };
  }, { address, fork: !!opts.fork });
  return account;
}
