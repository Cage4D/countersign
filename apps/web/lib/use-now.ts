"use client";
import { useEffect, useState } from "react";

/** A shared clock that ticks every `ms`. Starts at 0 on the server so the first render matches. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
