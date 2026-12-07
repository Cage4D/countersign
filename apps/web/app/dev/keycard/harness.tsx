"use client";
import { useEffect, useState } from "react";
import { keycard } from "@/lib/keycard/client.ts";

declare global { interface Window { __keycard?: typeof keycard } }

export function KeyCardHarness() {
  const [ready, setReady] = useState(false);
  useEffect(() => { window.__keycard = keycard; setReady(true); }, []);
  return <p data-ready={ready}>Key card worker harness</p>;
}
