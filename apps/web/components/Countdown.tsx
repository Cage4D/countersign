"use client";
import { serverNow } from "@/lib/server-clock.ts";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/cx.ts";
import { countdownText, toDate } from "@/lib/format.ts";

type Props = {
  /** Server-provided target (ISO, unix seconds or Date). The countdown never computes it. */
  target: string | number | Date;
  size?: "sm" | "lg";
  /** Blueprint coordinate above a large countdown, e.g. "CHEQUE 1 DUE IN". */
  coord?: string;
  /** Announced once when it reaches zero ("Cheque 1 can be cashed now"). */
  zeroMessage?: string;
  onZero?: () => void;
};

/** Tabular mono time remaining: mm:ss under an hour, "in 5 h" under a day, else the date. */
export function Countdown({ target, size = "sm", coord, zeroMessage, onZero }: Props) {
  const ms = toDate(target).getTime();
  const [now, setNow] = useState<number | null>(null); // client only: no hydration mismatch
  const fired = useRef(false);
  const onZeroRef = useRef(onZero);
  onZeroRef.current = onZero;

  useEffect(() => {
    fired.current = serverNow() >= ms;
    setNow(serverNow());
    const id = setInterval(() => {
      const n = serverNow();
      setNow(n);
      if (!fired.current && n >= ms) { fired.current = true; onZeroRef.current?.(); }
    }, 1000);
    return () => clearInterval(id);
  }, [ms]);

  const reached = now !== null && now >= ms;
  const text = now === null ? "––:––" : countdownText(ms, now);
  const el = (
    <span className={cx("cb-count", size === "lg" && "cb-count--lg")} role="timer" aria-live="off">
      {text}
      {zeroMessage && <span className="cb-sr" aria-live="polite">{reached && fired.current ? zeroMessage : ""}</span>}
    </span>
  );
  if (!coord) return el;
  return <div><div className="cb-coord" style={{ marginBottom: 4 }}>{coord}</div>{el}</div>;
}
