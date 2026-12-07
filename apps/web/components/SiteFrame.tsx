import type { ReactNode } from "react";
import { TopBar } from "./TopBar.tsx";

/** Every Chequebook page: top bar, flat black page, and the honest-limits footer. The grid lives only in <Stage>. */
export function SiteFrame({ children, hideLinks, grid = false }: { children: ReactNode; hideLinks?: boolean; grid?: boolean }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <TopBar hideLinks={hideLinks} />
      <main className={grid ? "cb-grid" : undefined} style={{ flex: 1 }}>{children}</main>
      <footer className="cb-muted" style={{ borderTop: "1px solid var(--line)", padding: "16px 24px", fontSize: 13 }}>
        Customer cheque signatures are ECDSA (tUSD8 requires it). What&apos;s post-quantum is where the merchant&apos;s future income goes.
      </footer>
    </div>
  );
}
