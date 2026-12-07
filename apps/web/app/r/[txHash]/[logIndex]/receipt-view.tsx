"use client";
import { ErrorCallout, ReceiptCard } from "@/components/index.ts";
import { Stage } from "@/components/Stage.tsx";
import { Spinner } from "@/components/icons.tsx";
import { isApiError } from "@/lib/api.ts";
import { useReceipt } from "@/lib/queries.ts";

const VALID = (tx: string, log: string) => /^0x[0-9a-fA-F]{64}$/.test(tx) && /^\d+$/.test(log);

/** Public receipt: no wallet needed. */
export function ReceiptView({ txHash, logIndex }: { txHash: string; logIndex: string }) {
  const valid = VALID(txHash, logIndex);
  const q = useReceipt(valid ? txHash : "", valid ? logIndex : "");
  return (
    <div className="cb-page" style={{ maxWidth: 820 }}>
      {!valid ? <ErrorCallout message="This receipt link is malformed." />
        : q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading the receipt…</p>
        : q.error || !q.data ? <ErrorCallout error={q.error}
            message={isApiError(q.error, "NOT_FOUND") ? "We haven't seen this event yet. If the transaction is new, try again in a minute." : undefined} />
        : <Stage coord={`RECEIPT · BLOCK ${q.data.blockNumber.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`}><ReceiptCard receipt={q.data} /></Stage>}
    </div>
  );
}
