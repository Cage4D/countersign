"use client";
import Link from "next/link";
import type { ChequebookView } from "@chequebook/shared";
import { ChequeCard, ErrorCallout, StatusChip } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { planSummary, shortDateTime } from "@/lib/format.ts";
import { useBooks } from "@/lib/queries.ts";
import { useWallet } from "@/lib/wallet.ts";

export function BooksView() {
  const w = useWallet();
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-4 py-10">
      <header className="bg-canvas flex flex-col gap-2">
        <span className="cb-coord">PAYER</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>Your cheque books</h1>
      </header>
      <WalletPrompt why="Connect the wallet that wrote your cheques to see them.">
        {w.address && <List payer={w.address} />}
      </WalletPrompt>
    </div>
  );
}

function List({ payer }: { payer: string }) {
  const q = useBooks(payer);
  if (q.isPending) return <p className="cb-muted flex items-center gap-2"><Spinner />Loading your books…</p>;
  if (q.error) return <ErrorCallout error={q.error} />;
  const books = [...q.data.books].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!books.length) return <p className="cb-muted bg-canvas">No cheque books for this wallet yet. Open a plan link from a merchant to write one.</p>;
  return <ul className="bg-canvas flex flex-col" style={{ listStyle: "none", margin: 0, padding: 0 }}>{books.map(b => <Item key={b.id} b={b} />)}</ul>;
}

function Item({ b }: { b: ChequebookView }) {
  const n = b.cheques.length;
  const cashed = b.cheques.filter(c => c.status === "CASHED").length;
  const next = b.cheques.find(c => c.status !== "CASHED" && c.status !== "CANCELLED" && c.status !== "EXPIRED");
  const first = b.cheques[0];
  return (
    <li>
      <Link href={`/book/${b.id}`} className="cb-row" style={{ textDecoration: "none", color: "inherit" }}>
        {first && <ChequeCard cheque={first} count={n} payee={b.merchant.name} amountDisplay={first.amountDisplay} variant="mini" decorative />}
        <div className="cb-row__main">
          <div className="cb-row__top">
            <span className="cb-row__amt">{b.merchant.name}</span>
            <span className="cb-row__when">{cashed} of {n} cashed</span>
          </div>
          <span className="cb-row__detail">{b.plan.name} · {planSummary(b.plan)} · written {shortDateTime(b.createdAt)}</span>
        </div>
        <div className="cb-row__end">{next && <StatusChip status={next.status} />}</div>
      </Link>
    </li>
  );
}
