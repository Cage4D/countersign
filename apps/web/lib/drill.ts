"use client";
import { useCallback, useState } from "react";
import type { DrillResponse } from "@chequebook/shared";
import type { DrillState } from "@/components/DrillPanel.tsx";
import { api } from "./api.ts";

/** POST /v1/demo/drill takes 10–25 s (two mined reverts). */
export function useDrill() {
  const [state, setState] = useState<DrillState>({ phase: "idle" });
  const run = useCallback(async () => {
    setState({ phase: "running" });
    try { setState({ phase: "done", result: await api<DrillResponse>("/demo/drill", { body: {} }) }); }
    catch (error) { setState({ phase: "error", error }); }
  }, []);
  /** Shows a drill answer kept from earlier in this tab (demo-session.ts), if nothing has run since. */
  const restore = useCallback((result: DrillResponse) => setState(s => (s.phase === "idle" ? { phase: "done", result } : s)), []);
  return { state, run, restore };
}
