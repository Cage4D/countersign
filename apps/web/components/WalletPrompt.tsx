"use client";
import type { ReactNode } from "react";
import { useWallet } from "@/lib/wallet.ts";
import { Button } from "./Button.tsx";
import { ErrorCallout } from "./ErrorCallout.tsx";

/**
 * Renders `children` once a wallet is connected on Aevum; otherwise the one step needed to get there.
 * `primary` makes that step the page's glossy action (when nothing else is).
 */
export function WalletPrompt({ children, why, primary = true }: { children: ReactNode; why?: string; primary?: boolean }) {
  const w = useWallet();
  if (w.onAevum) return <>{children}</>;
  if (w.wrongChain) {
    return (
      <ErrorCallout message="Your wallet is on another network. Switch to Aevum (44005) to continue."
        action={<Button size="sm" busy={w.switching} onClick={w.switchToAevum}>Switch to Aevum</Button>} />
    );
  }
  if (!w.hasWallet) {
    return <ErrorCallout tone="neutral" message="No browser wallet found. Install MetaMask or Rabby, then reload this page." />;
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant={primary ? "primary" : "outline"} busy={w.connecting || w.reconnecting} onClick={w.connect}>Connect wallet</Button>
      {why && <p className="cb-muted" style={{ margin: 0 }}>{why}</p>}
    </div>
  );
}
