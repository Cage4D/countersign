"use client";
import { useState } from "react";
import { IconBan, IconCircleCheck, IconCircleX, IconClock, IconClockPlay, IconHourglassEmpty, IconRotateClockwise, type Icon as TablerIcon } from "@tabler/icons-react";
import type { ShownStatus } from "./StatusChip.tsx";
import { Icon, Spinner } from "./icons.tsx";

const ICONS: Record<ShownStatus, TablerIcon | "spin"> = {
  UPCOMING: IconClock,
  DUE: IconClockPlay,
  LAPSED: IconHourglassEmpty,
  REFUSED: IconBan,
  CASHING: "spin",
  CASHED: IconCircleCheck,
  BOUNCED: IconRotateClockwise,
  CANCEL_REQUESTED: "spin",
  CANCELLED: IconCircleX,
  EXPIRED: IconHourglassEmpty,
};

function Glyph({ status }: { status: ShownStatus }) {
  const i = ICONS[status];
  return i === "spin" ? <Spinner size={13} /> : <Icon as={i} />;
}

/**
 * The status chip's icon. When `status` changes, the old icon fades out while the new one fades in and grows from .9
 * (bundle.css .cb-chip__out / .cb-chip__in, --dur-swap --ease-out), landing with ChequeRow's flash. The first render
 * doesn't animate. Both icons share one grid cell, so nothing in the chip moves; the outgoing one keeps its own
 * colour (data-status on it sets --chip-ic for its subtree).
 */
export function StatusChipIcon({ status }: { status: ShownStatus }) {
  const [cur, setCur] = useState(status);
  const [old, setOld] = useState<ShownStatus | null>(null);
  if (cur !== status) {
    // Changed this render: keep the outgoing icon for the cross-fade.
    setOld(cur);
    setCur(status);
  }
  return (
    <span className="cb-chip__icon">
      {old !== null && (
        <span key={`out-${old}`} className="cb-chip__out" data-status={old} onAnimationEnd={e => { if (e.target === e.currentTarget) setOld(null); }}><Glyph status={old} /></span>
      )}
      <span key={cur} className={old !== null ? "cb-chip__in" : undefined}><Glyph status={cur} /></span>
    </span>
  );
}
