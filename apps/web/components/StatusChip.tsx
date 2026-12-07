import { IconCircleCheck, IconCircleX, IconClock, IconHourglassEmpty, IconRotateClockwise, type Icon as TablerIcon } from "@tabler/icons-react";
import type { ChequeStatus } from "@chequebook/shared";
import { Icon, Spinner } from "./icons.tsx";

const MAP: Record<ChequeStatus, { icon: TablerIcon | "spin"; label: string }> = {
  UPCOMING: { icon: IconClock, label: "Upcoming" },
  CASHING: { icon: "spin", label: "Cashing…" },
  CASHED: { icon: IconCircleCheck, label: "Cashed" },
  BOUNCED: { icon: IconRotateClockwise, label: "Bounced, retrying" },
  CANCEL_REQUESTED: { icon: "spin", label: "Cancelling…" },
  CANCELLED: { icon: IconCircleX, label: "Cancelled" },
  EXPIRED: { icon: IconHourglassEmpty, label: "Expired" },
};

export const statusLabel = (s: ChequeStatus) => MAP[s].label;

/** Glossy status pill. Colour sits on the icon only; `label` overrides the copy (receipts: "Cheque cashed"). */
export function StatusChip({ status, label }: { status: ChequeStatus; label?: string }) {
  const m = MAP[status];
  return (
    <span className="cb-chip cb-gloss" data-status={status}>
      {m.icon === "spin" ? <Spinner size={13} /> : <Icon as={m.icon} />}
      {label ?? m.label}
    </span>
  );
}
