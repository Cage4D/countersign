"use client";
import { timeHM } from "@/lib/format.ts";
import { cashierState, useHealth } from "@/lib/tick-health.ts";
import { useNow } from "@/lib/use-now.ts";

/** One line: is the cashier (the minute ticks that cash due cheques) running? From /v1/health. */
export function CashierStatus({ style }: { style?: React.CSSProperties }) {
  const health = useHealth();
  const now = useNow(15_000);
  const s = cashierState(health.data, now);
  if (s.state === "unknown") return null;
  return (
    <span className="cb-muted" role="status" data-cashier={s.state} style={{ fontSize: 13, ...style }}>
      {s.state === "running"
        ? <>Cashier running · last run {timeHM(s.lastRun)}</>
        : <>Cashier paused{s.since ? <> since {timeHM(s.since)}</> : null}. Due cheques cash when it resumes, within their window.</>}
    </span>
  );
}
