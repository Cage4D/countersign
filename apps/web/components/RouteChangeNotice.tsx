import type { ReactNode } from "react";
import type { MerchantPublic } from "@chequebook/shared";
import { shortAddr, shortDateTime, timeHM, toDate } from "@/lib/format.ts";
import { NoticeBanner } from "./NoticeBanner.tsx";

/** The merchant is changing where cheques pay (PQ-signed). Reassurance plus a choice, never alarm. */
export function RouteChangeNotice({ merchant, action, now }: { merchant: MerchantPublic; action?: ReactNode; now: number }) {
  const pc = merchant.pendingChange;
  if (!pc) return null;
  const at = pc.activeAt ? toDate(pc.activeAt) : null;
  const when = at ? (now && at.toDateString() === new Date(now).toDateString() ? timeHM(at) : shortDateTime(at)) : "soon";
  const who = merchant.name.split(" ")[0];
  return (
    <NoticeBanner title={`${who} is changing where your cheques pay`} action={action}>
      New payout <b style={{ fontFamily: "var(--font-mono)" }} title={pc.newPayout}>{shortAddr(pc.newPayout)}</b>, effective <b>{when}</b>,
      signed with their post-quantum key. You can cancel your remaining cheques before then.
    </NoticeBanner>
  );
}
