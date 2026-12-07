import type { ChequeStatus } from "@chequebook/shared";
import { StatusChipIcon } from "./StatusChipIcon.tsx";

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

/** Labels; the icons live with the cross-fade in StatusChipIcon. */
const MAP: Record<ShownStatus, { label: string }> = {
  UPCOMING: { label: "Upcoming" },
  DUE: { label: "Due now" },
  LAPSED: { label: "Window passed" },
  CASHING: { label: "Cashing…" },
  CASHED: { label: "Cashed" },
  BOUNCED: { label: "Bounced, retrying" },
  CANCEL_REQUESTED: { label: "Cancelling…" },
  CANCELLED: { label: "Cancelled" },
  EXPIRED: { label: "Expired" },
};

export const statusLabel = (s: ShownStatus) => MAP[s].label;

/** Glossy status pill. Colour sits on the icon only (it cross-fades when the status changes); `label` overrides the copy (receipts: "Cheque cashed"). */
export function StatusChip({ status, label }: { status: ShownStatus; label?: string }) {
  const m = MAP[status];
  return (
    <span className="cb-chip cb-gloss" data-status={status}>
      <StatusChipIcon status={status} />
      {label ?? m.label}
    </span>
  );
}
