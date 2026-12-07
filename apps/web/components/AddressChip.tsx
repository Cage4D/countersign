"use client";
import { useEffect, useRef, useState } from "react";
import { IconCheck, IconCopy, IconExternalLink } from "@tabler/icons-react";
import { checksum, explorerAddress, shortAddr } from "@/lib/format.ts";
import { Icon } from "./icons.tsx";

/** Checksummed, shortened address with copy and explorer buttons. The full address is in `title` and the copy payload. */
export function AddressChip({ address, explorer = true, label }: { address: string; explorer?: boolean; label?: string }) {
  const full = checksum(address);
  const short = shortAddr(address);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try { await navigator.clipboard.writeText(full); } catch { return; }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1200);
  };

  return (
    <span className="cb-addr" title={full}>
      {short}
      <button type="button" className="cb-addr__btn" onClick={copy} data-copied={copied || undefined}
        aria-label={copied ? "Copied" : `Copy ${label ?? "address"} ${short}`}>
        <Icon as={copied ? IconCheck : IconCopy} />
      </button>
      {explorer && (
        <a className="cb-addr__btn" href={explorerAddress(full)} target="_blank" rel="noreferrer" aria-label={`Open ${label ?? "address"} in explorer`}>
          <Icon as={IconExternalLink} />
        </a>
      )}
      <span className="cb-sr" aria-live="polite">{copied ? "Copied" : ""}</span>
    </span>
  );
}
