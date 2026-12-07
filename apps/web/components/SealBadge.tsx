"use client";
import { useId, useState, type ReactNode } from "react";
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
    <span style={{ position: "relative", display: "inline-flex" }}>
      {sealTxUrl
        ? <a className="cb-seal" href={sealTxUrl} target="_blank" rel="noreferrer" {...handlers}>{body}</a>
        : <span className="cb-seal" tabIndex={tip ? 0 : undefined} {...handlers}>{body}</span>}
      {tip && (
        <span id={tipId} role="tooltip" className="cb-tip cb-gloss" data-state={open ? "open" : "closed"} data-instant={instant || undefined}
          style={{ position: "absolute", top: "calc(100% + 8px)", left: 0, zIndex: 20, width: "max-content", display: "block", pointerEvents: open ? undefined : "none" }}>
          {tip}
        </span>
      )}
    </span>
  );
}
