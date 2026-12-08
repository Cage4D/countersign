"use client";
import { Button, DrillPanel, ErrorCallout } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { useDrill } from "@/lib/drill.ts";
import { useApiConfig } from "@/lib/queries.ts";

export function DrillView() {
  const config = useApiConfig();
  const drill = useDrill();
  return (
    <div className="cb-page cb-page--wide">
      <header className="flex flex-col gap-2">
        <span className="cb-coord">Q-DAY DRILL · NORTHWIND HOSTING</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>What if the everyday key is stolen?</h1>
        <p className="cb-muted" style={{ margin: 0, maxWidth: 640 }}>
          We hand an attacker Northwind&apos;s admin wallet and let them try to point every future cheque at themselves, on the real chain.
        </p>
      </header>
      {config.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        // A failed /config (often a 429) is not "this isn't the demo": say what happened and offer a retry.
        : config.isError ? <ErrorCallout error={config.error} action={<Button size="sm" busy={config.isFetching} onClick={() => config.refetch()}>Try again</Button>} />
        : !config.data?.demoMode ? <ErrorCallout tone="neutral" message="The drill runs only on the demo deployment." />
        : <div><DrillPanel state={drill.state} onRun={drill.run} /></div>}
    </div>
  );
}
