import type { chequeBook } from "@chequebook/shared";
import { CHAIN_ID, REGISTRY, type ChequeView } from "@chequebook/shared";
import { cx } from "@/lib/cx.ts";
import { chequeDate, dayMonth, sameDay, short44, shortAddr, shortDateTime, timeHM, toDate } from "@/lib/format.ts";
import { serverNow } from "@/lib/server-clock.ts";

/** One element of `chequeBook(planId, plan, payer, startTime)` from @chequebook/shared. */
export type BookCheque = ReturnType<typeof chequeBook>[number];

type Props = {
  /** A cheque from `chequeBook()` (previews, signing) or from the API (book rows): never computed here. */
  cheque: BookCheque | ChequeView;
  /** N in "cheque i of N". */
  count: number;
  payee: string;
  /** From the API (`amountDisplay`), e.g. "0.50". */
  amountDisplay: string;
  variant?: "full" | "mini";
  /** signed: gloss. ghost: not signed yet (outline). void: cancelled (hatched gloss). */
  state?: "signed" | "ghost" | "void";
  /** Mini cheques inside rows are decorative (the row carries the words). */
  decorative?: boolean;
  /**
   * Render the date and time slots empty (same layout). For server-rendered sample cheques whose times are local:
   * the server can't know the visitor's timezone, so the client fills them in after mount.
   */
  hideDates?: boolean;
  /** Mini only: replaces the "i/N" corner (a finished book in a list shows "cashed/N" there instead). */
  corner?: string;
  /** Before a wallet connects the nonce isn't known (it depends on the payer): the MICR shows dots, not a fake value. */
  hideNonce?: boolean;
};

function facts(c: BookCheque | ChequeView) {
  const registry = "typedData" in c ? c.typedData.message.to : REGISTRY;
  const chainId = "typedData" in c ? c.typedData.domain.chainId : CHAIN_ID;
  return { registry, chainId, after: toDate(c.validAfter), before: toDate(c.validBefore) };
}

/** The centrepiece: a glossy black landscape cheque, lit from the left, with a MICR line. */
export function ChequeCard({ cheque, count, payee, amountDisplay, variant = "full", state = "signed", decorative, hideNonce, corner, hideDates }: Props) {
  const { registry, chainId, after, before } = facts(cheque);
  const n = cheque.i + 1;
  const stateWords = state === "ghost" ? ", not signed yet" : state === "void" ? ", cancelled" : "";
  const label = `Cheque ${n} of ${count} to ${payee}, ${amountDisplay} tUSD8, dated ${chequeDate(after)}${stateWords}`;
  const cls = cx("cb-cheque", variant === "mini" && "cb-cheque--mini", state === "ghost" ? "cb-cheque--ghost" : "cb-gloss", state === "void" && "is-void");
  const a11y = decorative ? { "aria-hidden": true as const } : { "aria-label": label };

  if (variant === "mini") {
    return (
      <article className={cls} {...a11y}>
        <div className="cb-cheque__head"><span>{corner ?? `${n}/${count}`}</span><span>{hideDates ? "\u00a0" : sameDay(after, new Date(serverNow())) ? timeHM(after) : dayMonth(after)}</span></div>
        <span />
        <span className="cb-cheque__amt">{amountDisplay}</span>
      </article>
    );
  }

  return (
    <article className={cls} {...a11y}>
      <div className="cb-cheque__head"><span>No. {n}/{count}</span><span>{hideDates ? "\u00a0" : chequeDate(after)}</span></div>
      <p className="cb-cheque__fine">Can only be cashed by the Countersign registry, into the sealed payout</p>
      <div className="cb-cheque__payee"><small>Pay to</small>{payee}</div>
      <div className="cb-cheque__row">
        <span className="cb-cheque__amt">{amountDisplay}<small>tUSD8</small></span>
        <span className="cb-cheque__valid">valid until<br />{hideDates ? "\u00a0" : sameDay(after, before) ? timeHM(before) : shortDateTime(before)}</span>
      </div>
      <div className="cb-cheque__micr" aria-hidden="true">
        <span>⑆{chainId}⑆ {shortAddr(registry)}</span>
        <span>⑈{hideNonce ? "····…····" : short44(cheque.nonce)}⑈</span>
      </div>
    </article>
  );
}
