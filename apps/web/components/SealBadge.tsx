"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IconShieldCheck } from "@tabler/icons-react";
import { duration, short44 } from "@/lib/format.ts";
import { Icon } from "./icons.tsx";

type Props = {
  /** The merchant's ML-DSA-65 key hash; shown as the 4 … 4 fingerprint. */
  pqKeyHash?: string | null;
  /** Links to the registration (seal) transaction. */
  sealTxUrl?: string | null;
  /** With both, the tooltip explains who can change the payout and how long it takes. */
  merchantName?: string;
  routeDelaySec?: number;
  children?: ReactNode;
};

/** The only blue pill: "protected by the merchant's post-quantum key", and nothing else. */
export function SealBadge({ pqKeyHash, sealTxUrl, merchantName, routeDelaySec, children = "Payout sealed with ML-DSA-65" }: Props) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  // Opened from the keyboard: show and hide without the fade, so tabbing through stays instant.
  const [instant, setInstant] = useState(false);
  // Keep the tooltip on screen. It hangs from the badge's left edge and is up to 300 px wide, so near the right
  // edge of a phone it ran past the viewport, and even closed (it stays in the layout to fade) it widened the page.
  const anchor = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<{ left: number; maxWidth: number } | null>(null);
  useEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const measure = () => {
      const vw = document.documentElement.clientWidth;
      const maxWidth = Math.min(300, vw - 32);
      const x = el.getBoundingClientRect().left;
      setFit({ maxWidth, left: Math.min(0, vw - 16 - x - maxWidth) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);
  const tip = merchantName && routeDelaySec != null
    ? `Only ${merchantName}'s post-quantum key can change where your cheques pay. Changes take ${duration(routeDelaySec)} and you'll be told first.`
    : null;
  const body = (
    <>
      <Icon as={IconShieldCheck} />
      {children}
      {pqKeyHash && <span className="cb-seal__fp">{short44(pqKeyHash)}</span>}
    </>
  );
  const handlers = tip ? {
    "aria-describedby": tipId,
    onMouseEnter: () => { setInstant(false); setOpen(true); }, onMouseLeave: () => setOpen(false),
    onFocus: (e: { currentTarget: Element }) => { if (e.currentTarget.matches(":focus-visible")) setInstant(true); setOpen(true); },
    onBlur: () => setOpen(false),
    onKeyDown: (e: { key: string }) => { if (e.key === "Escape") setOpen(false); },
  } : {};

  return (
    <span ref={anchor} style={{ position: "relative", display: "inline-flex" }}>
      {sealTxUrl
        ? <a className="cb-seal" href={sealTxUrl} target="_blank" rel="noreferrer" {...handlers}>{body}</a>
        : <span className="cb-seal" tabIndex={tip ? 0 : undefined} {...handlers}>{body}</span>}
      {tip && (
        <span id={tipId} role="tooltip" className="cb-tip cb-gloss" data-state={open ? "open" : "closed"} data-instant={instant || undefined}
          style={{ position: "absolute", top: "calc(100% + 8px)", left: fit?.left ?? 0, maxWidth: fit?.maxWidth, zIndex: 20, width: "max-content", display: "block", pointerEvents: open ? undefined : "none" }}>
          {tip}
        </span>
      )}
    </span>
  );
}
