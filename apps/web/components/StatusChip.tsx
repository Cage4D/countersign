import { IconCircleCheck, IconCircleX, IconClock, IconClockPlay, IconHourglassEmpty, IconRotateClockwise, type Icon as TablerIcon } from "@tabler/icons-react";
import type { ChequeStatus } from "@chequebook/shared";
import { Icon, Spinner } from "./icons.tsx";

/**
 * What a cheque row shows. The API's status only moves when the cashier tick runs, so an UPCOMING cheque whose
 * date has passed is shown by time instead: DUE inside its cash window, LAPSED once the window has closed.
 */
export type ShownStatus = ChequeStatus | "DUE" | "LAPSED";

export function shownStatus(c: { status: ChequeStatus; dueAt: string | number | Date; expiresAt: string | number | Date }, now: number): ShownStatus {
  if (c.status !== "UPCOMING" || !now) return c.status;
  if (now >= new Date(c.expiresAt).getTime()) return "LAPSED";
  if (now >= new Date(c.dueAt).getTime()) return "DUE";
  return "UPCOMING";
}

const MAP: Record<ShownStatus, { icon: TablerIcon | "spin"; label: string }> = {
  UPCOMING: { icon: IconClock, label: "Upcoming" },
  DUE: { icon: IconClockPlay, label: "Due now" },
  LAPSED: { icon: IconHourglassEmpty, label: "Window passed" },
  CASHING: { icon: "spin", label: "Cashing…" },
  CASHED: { icon: IconCircleCheck, label: "Cashed" },
  BOUNCED: { icon: IconRotateClockwise, label: "Bounced, retrying" },
  CANCEL_REQUESTED: { icon: "spin", label: "Cancelling…" },
  CANCELLED: { icon: IconCircleX, label: "Cancelled" },
  EXPIRED: { icon: IconHourglassEmpty, label: "Expired" },
};

export const statusLabel = (s: ShownStatus) => MAP[s].label;

/** Glossy status pill. Colour sits on the icon only; `label` overrides the copy (receipts: "Cheque cashed"). */
export function StatusChip({ status, label }: { status: ShownStatus; label?: string }) {
  const m = MAP[status];
  return (
    <span className="cb-chip cb-gloss" data-status={status}>
      {m.icon === "spin" ? <Spinner size={13} /> : <Icon as={m.icon} />}
      {label ?? m.label}
    </span>
  );
}
