"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconWritingSign } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { useAccount, useBlockNumber, useConnect, useSwitchChain } from "wagmi";
import { aevum } from "@chequebook/shared";
import { describeError } from "@/lib/errors.ts";
import { AddressChip } from "./AddressChip.tsx";
import { Button } from "./Button.tsx";
import { Icon } from "./icons.tsx";

const LINKS = [
  { href: "/books", label: "My books" },
  { href: "/drill", label: "Q-Day drill" },
  { href: "/merchant", label: "Merchant" },
];

export type NetworkState = "ok" | "wrong" | "disconnected";

type ViewProps = {
  network: NetworkState;
  address?: string;
  /** Hide the main links (the /demo split screen). */
  hideLinks?: boolean;
  current?: string;
  onConnect?: () => void;
  onSwitch?: () => void;
  connecting?: boolean;
  switching?: boolean;
  /** Latest Aevum block, from the RPC every ~10 s. */
  block?: bigint;
  /** Bumps when the block changes: the dot pulses once. */
  pulse?: number;
  /** One line about the last connect or switch that didn't go through ("Your wallet already has a request waiting…"). */
  walletNote?: string | null;
};

/** Presentational bar: brand, links, network chip, address. Flat, never glossy. */
export function TopBarView({ network, address, hideLinks, current, onConnect, onSwitch, connecting, switching, block, pulse, walletNote }: ViewProps) {
  return (
    <header className="cb-top">
      <Link className="cb-top__brand" href="/"><Icon as={IconWritingSign} />Countersign</Link>
      {!hideLinks && (
        <nav className="cb-top__links" aria-label="Main">
          {LINKS.map(l => (
            <Link key={l.href} href={l.href} aria-current={current?.startsWith(l.href) ? "page" : undefined}>{l.label}</Link>
          ))}
        </nav>
      )}
      <div className="cb-top__end">
        {walletNote && <span className="cb-muted" role="status" style={{ fontSize: 13, maxWidth: 340, lineHeight: 1.3 }}>{walletNote}</span>}
        {network === "wrong" ? (
          <>
            <span className="cb-net cb-net--wrong" role="status"><span className="cb-net__dot" aria-hidden="true" />Wrong network</span>
            <Button size="sm" variant="primary" onClick={onSwitch} busy={switching}>Switch to Aevum</Button>
          </>
        ) : (
          <span className="cb-net" title={`Aevum (chain ${aevum.id})`}>
            <span key={pulse} className={pulse ? "cb-net__dot is-pulse" : "cb-net__dot"} aria-hidden="true" />
            {block !== undefined ? <>Aevum · block <span className="t-mono-data" style={{ fontSize: 12 }}>{block.toLocaleString("en-US")}</span></> : <>Aevum {aevum.id}</>}
          </span>
        )}
        {network === "disconnected" || !address
          ? <Button size="sm" onClick={onConnect} busy={connecting}>Connect wallet</Button>
          : <AddressChip address={address} label="your address" />}
      </div>
    </header>
  );
}

/** The top bar wired to the wallet: detects the wrong network and switches (adding Aevum if the wallet lacks it). */
export function TopBar({ hideLinks }: { hideLinks?: boolean }) {
  const pathname = usePathname();
  const { address, chainId, status } = useAccount();
  const { connect, connectors, isPending: connecting, error: connectError } = useConnect();
  const { switchChain, isPending: switching, error: switchError } = useSwitchChain();
  // A connect or switch that fails (rejected, a request already open in the wallet, Aevum unknown) says so for a while.
  const [walletNote, setWalletNote] = useState<string | null>(null);
  const failed = connectError ?? switchError;
  useEffect(() => {
    if (!failed) return;
    setWalletNote(describeError(failed).message);
    const t = setTimeout(() => setWalletNote(null), 8000);
    return () => clearTimeout(t);
  }, [failed]);
  const network: NetworkState = status !== "connected" ? "disconnected" : chainId === aevum.id ? "ok" : "wrong";
  const { data: block } = useBlockNumber({ chainId: aevum.id, query: { refetchInterval: 10_000 } });
  const [pulse, setPulse] = useState(0);
  const seen = useRef<bigint | undefined>(undefined);
  useEffect(() => {
    if (block === undefined) return;
    if (seen.current !== undefined && block !== seen.current) setPulse(p => p + 1);
    seen.current = block;
  }, [block]);
  return (
    <TopBarView
      network={network}
      address={address}
      hideLinks={hideLinks}
      current={pathname}
      connecting={connecting || status === "reconnecting"}
      switching={switching}
      block={block}
      pulse={pulse}
      walletNote={walletNote}
      onConnect={() => { const c = connectors[0]; if (c) connect({ connector: c, chainId: aevum.id }); }}
      onSwitch={() => switchChain({ chainId: aevum.id, addEthereumChainParameter: { rpcUrls: [...aevum.rpcUrls.default.http], blockExplorerUrls: [aevum.blockExplorers.default.url] } })}
    />
  );
}
