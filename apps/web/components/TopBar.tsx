"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconNotebook } from "@tabler/icons-react";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { aevum } from "@chequebook/shared";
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
};

/** Presentational bar: brand, links, network chip, address. Flat, never glossy. */
export function TopBarView({ network, address, hideLinks, current, onConnect, onSwitch, connecting, switching }: ViewProps) {
  return (
    <header className="cb-top">
      <Link className="cb-top__brand" href="/"><Icon as={IconNotebook} />Chequebook</Link>
      {!hideLinks && (
        <nav className="cb-top__links" aria-label="Main">
          {LINKS.map(l => (
            <Link key={l.href} href={l.href} aria-current={current?.startsWith(l.href) ? "page" : undefined}>{l.label}</Link>
          ))}
        </nav>
      )}
      <div className="cb-top__end">
        {network === "wrong" ? (
          <>
            <span className="cb-net cb-net--wrong" role="status"><span className="cb-net__dot" aria-hidden="true" />Wrong network</span>
            <Button size="sm" variant="primary" onClick={onSwitch} busy={switching}>Switch to Aevum</Button>
          </>
        ) : (
          <span className="cb-net"><span className="cb-net__dot" aria-hidden="true" />Aevum {aevum.id}</span>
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
  const { connect, connectors, isPending: connecting } = useConnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const network: NetworkState = status !== "connected" ? "disconnected" : chainId === aevum.id ? "ok" : "wrong";
  return (
    <TopBarView
      network={network}
      address={address}
      hideLinks={hideLinks}
      current={pathname}
      connecting={connecting || status === "reconnecting"}
      switching={switching}
      onConnect={() => { const c = connectors[0]; if (c) connect({ connector: c, chainId: aevum.id }); }}
      onSwitch={() => switchChain({ chainId: aevum.id, addEthereumChainParameter: { rpcUrls: [...aevum.rpcUrls.default.http], blockExplorerUrls: [aevum.blockExplorers.default.url] } })}
    />
  );
}
