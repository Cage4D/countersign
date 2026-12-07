"use client";
import Link from "next/link";
import type { ChequebookView } from "@chequebook/shared";
import { ChequeCard, ErrorCallout, StatusChip } from "@/components/index.ts";
import { SAMPLE_PAYEE, sampleCheques } from "@/lib/samples.ts";
import { useNow } from "@/lib/use-now.ts";
import { Spinner } from "@/components/icons.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { planSummary, shortDateTime } from "@/lib/format.ts";
import { useBooks } from "@/lib/queries.ts";
import { useWallet } from "@/lib/wallet.ts";

export function BooksView() {
  const w = useWallet();
  return (
    <div className="cb-page" style={{ maxWidth: 960 }}>
      <header className="flex flex-col gap-2">
        <span className="cb-coord">PAYER</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>Your cheque books</h1>
      </header>
      <WalletPrompt why="Connect the wallet that wrote your cheques to see them.">
        {w.address && <List payer={w.address} />}
      </WalletPrompt>
      {!w.onAevum && <Example />}
    </div>
  );
}

function List({ payer }: { payer: string }) {
  const q = useBooks(payer);
  if (q.isPending) return <p className="cb-muted flex items-center gap-2"><Spinner />Loading your books…</p>;
  if (q.error) return <ErrorCallout error={q.error} />;
  const books = [...q.data.books].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!books.length) return <p className="cb-muted">No cheque books for this wallet yet. Open a plan link from a merchant to write one.</p>;
  return <ul className="flex flex-col" style={{ listStyle: "none", margin: 0, padding: 0 }}>{books.map(b => <Item key={b.id} b={b} />)}</ul>;
}

/** Before a wallet connects: what a book looks like here, clearly marked as an example. */
function Example() {
  const now = useNow(60_000);
  if (!now) return null;
  const cheques = sampleCheques(now - 4 * 60_000, ["CASHED", "CASHED", "UPCOMING"]);
  return (
    <section className="flex flex-col gap-3" aria-label="Example cheque book">
      <span className="cb-coord">EXAMPLE · WHAT YOU&apos;LL SEE</span>
      <div className="cb-row" aria-describedby="example-note" style={{ opacity: 0.85 }}>
        <ChequeCard cheque={cheques[2]!} count={3} payee={SAMPLE_PAYEE} amountDisplay="0.50" variant="mini" decorative />
        <div className="cb-row__main">
          <div className="cb-row__top">
            <span className="cb-row__amt">{SAMPLE_PAYEE} <span className="cb-chip" style={{ marginLeft: 8, border: "1px solid var(--line-bright)", color: "var(--ink-2)" }}>Example</span></span>
            <span className="cb-row__when">2 of 3 cashed</span>
          </div>
          <span className="cb-row__detail">Starter · 0.50 tUSD8 every 2 min × 3</span>
        </div>
        <div className="cb-row__end"><StatusChip status="UPCOMING" /></div>
      </div>
      <p id="example-note" className="cb-muted" style={{ margin: 0, fontSize: 14 }}>
        Each book you write appears here with its progress. Cancel any future cheque from the book, for free.
      </p>
    </section>
  );
}

function Item({ b }: { b: ChequebookView }) {
  const n = b.cheques.length;
  const cashed = b.cheques.filter(c => c.status === "CASHED").length;
  const next = b.cheques.find(c => c.status !== "CASHED" && c.status !== "CANCELLED" && c.status !== "EXPIRED");
  // A running book's mini is its next live cheque ("2/3" = cheque 2 is next). A finished book's mini is its
  // outcome: "cashed/N", glossy if every cheque was cashed, void if any was cancelled or expired.
  const done = !next && n > 0;
  const shown = next ?? b.cheques[n - 1];
  const lost = b.cheques.filter(c => c.status === "CANCELLED" || c.status === "EXPIRED");
  const word = lost.every(c => c.status === "CANCELLED") ? "cancelled" : lost.every(c => c.status === "EXPIRED") ? "expired" : "ended";
  const outcome = !done ? null
    : cashed === n ? <StatusChip status="CASHED" label="All cashed" />
    : <StatusChip status={word === "cancelled" ? "CANCELLED" : "EXPIRED"} label={cashed === 0 ? word[0].toUpperCase() + word.slice(1) : `${lost.length} ${word}`} />;
  return (
    <li>
      <Link href={`/book/${b.id}`} className="cb-row" style={{ textDecoration: "none", color: "inherit" }}>
        {shown && <ChequeCard cheque={shown} count={n} payee={b.merchant.name} amountDisplay={shown.amountDisplay} variant="mini" decorative
          corner={done ? `${cashed}/${n}` : undefined} state={done && cashed < n ? "void" : "signed"} />}
        <div className="cb-row__main">
          <div className="cb-row__top">
            <span className="cb-row__amt">{b.merchant.name}</span>
            <span className="cb-row__when">{cashed} of {n} cashed</span>
          </div>
          <span className="cb-row__detail">{b.plan.name} · {planSummary(b.plan)} · written {shortDateTime(b.createdAt)}</span>
        </div>
        <div className="cb-row__end">
          {next ? <StatusChip status={next.status} /> : outcome}
        </div>
      </Link>
    </li>
  );
}
