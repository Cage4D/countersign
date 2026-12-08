"use client";
import { startTransition, useEffect, useState } from "react";
import { serverNow } from "./server-clock.ts";

/**
 * A shared clock that ticks every `ms`, on the API's time (lib/server-clock.ts), not the device's. Starts at 0 on the server so the first render matches.
 * Updates are transitions: the post-hydration render of time-dependent UI (the cheque writer, countdowns)
 * is time-sliced instead of one long task, and never blocks input.
 */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => startTransition(() => setNow(serverNow()));
    tick();
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
