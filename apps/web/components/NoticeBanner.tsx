import type { ReactNode } from "react";
import { IconClockPause, IconCoins, IconShieldCheck } from "@tabler/icons-react";
import { cx } from "@/lib/cx.ts";

type Props = {
  /** seal: a legitimate, PQ-signed payout change (reassurance plus choice). warn: low balance. delay: cashing is held up. */
  variant?: "seal" | "warn" | "delay";
  title: ReactNode;
  children: ReactNode;
  action?: ReactNode;
};

/** Glossy notice bar above the page content. Never blocks writing. */
export function NoticeBanner({ variant = "seal", title, children, action }: Props) {
  const I = variant === "seal" ? IconShieldCheck : variant === "delay" ? IconClockPause : IconCoins;
  return (
    <section className={cx("cb-notice cb-gloss", variant !== "seal" && "cb-notice--warn")} role="status" aria-live="polite">
      <span className="cb-notice__icon"><I size="1em" stroke={1.75} aria-hidden="true" /></span>
      <div>
        <div className="cb-notice__title">{title}</div>
        <div className="cb-notice__body">{children}</div>
      </div>
      {action ?? <span />}
    </section>
  );
}
