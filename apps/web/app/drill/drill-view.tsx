"use client";
import { DrillPanel, ErrorCallout } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { useDrill } from "@/lib/drill.ts";
import { useApiConfig } from "@/lib/queries.ts";

export function DrillView() {
  const config = useApiConfig();
  const drill = useDrill();
  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-8 px-4 py-10">
      <header className="bg-canvas flex flex-col gap-2">
        <span className="cb-coord">Q-DAY DRILL · NORTHWIND HOSTING</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>What if the everyday key is stolen?</h1>
        <p className="cb-muted" style={{ margin: 0, maxWidth: 640 }}>
          We hand an attacker Northwind&apos;s admin wallet and let them try to point every future cheque at themselves, on the real chain.
        </p>
      </header>
      {config.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        : !config.data?.demoMode ? <ErrorCallout tone="neutral" message="The drill runs only on the demo deployment." />
        : <div className="bg-canvas"><DrillPanel state={drill.state} onRun={drill.run} /></div>}
    </div>
  );
}
