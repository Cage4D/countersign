"use client";
import { useEffect, useState } from "react";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { aevum } from "@chequebook/shared";

/** Wallet state the pages need: connected, on Aevum, and the two actions to get there. */
export function useWallet() {
  const { address, chainId, status } = useAccount();
  const { connect, connectors, isPending: connecting, error: connectError } = useConnect();
  const { switchChain, switchChainAsync, isPending: switching, error: switchError } = useSwitchChain();
  const connected = status === "connected" && !!address;
  // Checked after mount so the server render and the first client render agree.
  const [hasWallet, setHasWallet] = useState(true);
  useEffect(() => { setHasWallet(!!(window as { ethereum?: unknown }).ethereum); }, []);
  return {
    address: connected ? address : undefined,
    connected,
    onAevum: connected && chainId === aevum.id,
    wrongChain: connected && chainId !== aevum.id,
    reconnecting: status === "reconnecting" || status === "connecting",
    hasWallet,
    connecting,
    switching,
    connectError,
    switchError,
    connect: () => { const c = connectors[0]; if (c) connect({ connector: c, chainId: aevum.id }); },
    switchToAevum: () => switchChain({ chainId: aevum.id, addEthereumChainParameter: addParams }),
    switchToAevumAsync: () => switchChainAsync({ chainId: aevum.id, addEthereumChainParameter: addParams }),
  };
}

const addParams = {
  rpcUrls: [...aevum.rpcUrls.default.http],
  blockExplorerUrls: [aevum.blockExplorers.default.url],
};
