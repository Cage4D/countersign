"use client";
import { useCallback } from "react";
import { useAccount } from "wagmi";
import type { Address, EIP1193Provider } from "viem";
import { isUnauthorized } from "./errors.ts";

/**
 * A wallet can drop this site's access while wagmi still shows the account as connected: MetaMask after the
 * account is switched, the site is disconnected from the extension, or permissions are reset. wagmi reconnects
 * from its stored state, so the page looks fine, but every signature request then fails with EIP-1193 4100
 * ("not authorized"). This runs `sign`; on 4100 it asks the wallet to grant access again (its account picker)
 * and retries once. If the wallet comes back with a different account, the original error stands: wagmi picks up
 * the new account and the page resets for it.
 */
export function useWithWalletAccess() {
  const { connector } = useAccount();
  return useCallback(async <T,>(account: Address | undefined, sign: () => Promise<T>): Promise<T> => {
    try {
      return await sign();
    } catch (e) {
      if (!isUnauthorized(e) || !connector) throw e;
      const provider = (await connector.getProvider()) as EIP1193Provider;
      let granted: readonly Address[];
      try {
        // Always shows the picker, even when the wallet still allows some other account here.
        await provider.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
        granted = await provider.request({ method: "eth_accounts" });
      } catch (p) {
        if ((p as { code?: number })?.code !== -32601 && (p as { code?: number })?.code !== 4200) throw p;
        granted = await provider.request({ method: "eth_requestAccounts" }); // wallets without the permissions API
      }
      if (account && !granted.some(a => a.toLowerCase() === account.toLowerCase())) throw e;
      return await sign();
    }
  }, [connector]);
}
