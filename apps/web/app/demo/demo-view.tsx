"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useReadContract } from "wagmi";
import { formatUnits } from "viem";
import { REGISTRY, TUSD8, tusd8Abi, type ChequebookView, type PlanResponse } from "@chequebook/shared";
import { ButtonLink, CashierStatus, DrillPanel, ErrorCallout, NorthwindPanel, ResultCard, StepTracker, JUDGE_PATH } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { api } from "@/lib/api.ts";
import { loadDemo, loadPresenter, saveDemo, savePresenter, sessionStore } from "@/lib/demo-session.ts";
import { useDrill } from "@/lib/drill.ts";
import { toDate } from "@/lib/format.ts";
import { useApiConfig, useDemoMerchantStatus } from "@/lib/queries.ts";
import { useNow } from "@/lib/use-now.ts";
import { BookView } from "../book/[id]/book-view.tsx";
import { PlanView } from "../p/[planId]/plan-view.tsx";

/**
 * Spec §8.2: payer flow (left), Northwind's own site (right), the judge path on top.
 * Progress is derived from real data: the book's statuses, the drill response and Northwind's route notice.
 */
export function DemoView({ planId, initialBook, initialPlan }: { planId: string; initialBook: string | null; initialPlan?: PlanResponse }) {
  const router = useRouter();
  const config = useApiConfig();
  const nw = useDemoMerchantStatus();
  const drill = useDrill();
  const now = useNow(1000);
  const [bookId, setBookId] = useState<string | null>(initialBook);
  const [book, setBook] = useState<ChequebookView | null>(null);
  const [presenter, setPresenter] = useState(false);
  const drillRef = useRef<HTMLDivElement>(null);

  // The route notice present when the demo opened doesn't count as step 5. After a reload, that's the one saved
  // with the book (demo-session.ts), not whatever is showing now.
  const firstNotice = useRef<string | null | undefined>(undefined);
  if (firstNotice.current === undefined && nw.data) {
    const saved = bookId ? loadDemo(sessionStore(), bookId).baseline : undefined;
    firstNotice.current = saved !== undefined ? saved : (nw.data.routeNotice?.txHash ?? null);
  }
  const notice = nw.data?.routeNotice;
  const freshNotice = !!notice && notice.txHash !== firstNotice.current && (notice.kind === "scheduled" || notice.kind === "changed");

  const drillOk = drill.state.phase === "done" && drill.state.result.payoutUnchanged;
  const done = [
    true,
    !!bookId,
    book?.cheques[0]?.status === "CASHED",
    drillOk,
    freshNotice,
    book?.cheques[2]?.status === "CANCELLED" || book?.cheques[2]?.status === "CANCEL_REQUESTED",
  ];
  const firstOpen = done.slice(0, 5).findIndex(d => !d);
  const current = firstOpen === -1 ? (done[5] ? 6 : 5) : firstOpen;

  // Keep this book's progress for the tab: a reload (or waiting out "Too many requests") must not lose the drill
  // or the payout-change step, or the result card never appears.
  const { restore } = drill;
  useEffect(() => {
    if (!bookId) return;
    const saved = loadDemo(sessionStore(), bookId);
    if (saved.drill) restore(saved.drill);
  }, [bookId, restore]);
  useEffect(() => {
    if (bookId && firstNotice.current !== undefined) saveDemo(sessionStore(), bookId, { baseline: firstNotice.current });
  }, [bookId, nw.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (bookId && drill.state.phase === "done") saveDemo(sessionStore(), bookId, { drill: drill.state.result });
  }, [bookId, drill.state]);
  useEffect(() => { setPresenter(loadPresenter(sessionStore())); }, []);
  const togglePresenter = (on: boolean) => { setPresenter(on); savePresenter(sessionStore(), on); };

  const held = useReadContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [REGISTRY], query: { enabled: firstOpen === -1, refetchInterval: 15_000 } });

  // Presenter mode: nudge the cashier when a cheque is due, and bring the drill up once cheque 1 has cashed.
  useEffect(() => {
    if (!presenter || !book) return;
    const due = book.cheques.some(c => (c.status === "UPCOMING" || c.status === "BOUNCED") && now >= toDate(c.dueAt).getTime() && now < toDate(c.expiresAt).getTime());
    if (!due) return;
    const t = setTimeout(() => { void api("/demo/nudge", { body: {} }).catch(() => {}); }, 0);
    const iv = setInterval(() => { void api("/demo/nudge", { body: {} }).catch(() => {}); }, 10_000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [presenter, book, Math.floor(now / 10_000)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (presenter && done[2]) drillRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [presenter, done[2]]); // eslint-disable-line react-hooks/exhaustive-deps

  const onWritten = (id: string) => {
    setBookId(id);
    router.replace(`/demo?plan=${planId}&book=${id}`, { scroll: false });
  };

  if (config.data && !config.data.demoMode) {
    return <div className="mx-auto max-w-[600px] px-4 py-10"><ErrorCallout tone="neutral" message="The split-screen demo runs only on the demo deployment." /></div>;
  }

  const showDrill = done[2] || presenter;
  const blocked = drill.state.phase === "done" ? drill.state.result.results.filter(r => r.status === "reverted").length : 0;

  return (
    <div className="grid gap-6 px-4 py-6 lg:grid-cols-[320px_minmax(0,1fr)_minmax(0,1fr)]" style={{ alignItems: "start" }}>
      <aside className="flex flex-col gap-4 lg:sticky" style={{ top: 16 }}>
        <span className="cb-coord">JUDGE PATH</span>
        <StepTracker steps={JUDGE_PATH} current={current} />
        <label className="cb-check"><input type="checkbox" checked={presenter} onChange={e => togglePresenter(e.target.checked)} /> Presenter mode</label>
        <p className="cb-muted" style={{ margin: 0, fontSize: 13 }}>Cashes due cheques without waiting for the minute tick, and opens the drill after cheque 1.</p>
        <CashierStatus />
        {bookId && <ButtonLink size="sm" variant="ghost" href={`/demo?plan=${planId}`} onClick={() => { setBookId(null); setBook(null); }}>Start over</ButtonLink>}
      </aside>

      <section aria-label="Payer" className="flex min-w-0 flex-col gap-6">
        <span className="cb-coord">PAYER · ANY WALLET</span>
        <div className="cb-embed cb-cq">
          {bookId ? <BookView id={bookId} lowBalance={false} onData={setBook} /> : <PlanView planId={planId} onWritten={onWritten} initial={initialPlan} />}
        </div>
        {showDrill && (
          <div ref={drillRef} className="flex flex-col gap-4" style={{ scrollMarginTop: 16 }}>
            <span className="cb-coord">STEP 4 · Q-DAY DRILL</span>
            <DrillPanel state={drill.state} onRun={drill.run} nextHref="/merchant/payout" />
          </div>
        )}
        {drillOk && !done[4] && (
          <div className="cb-box flex flex-col gap-3">
            <span className="cb-box__coord cb-coord">STEP 5 · THE RIGHT WAY</span>
            <p style={{ margin: 0 }}>On the presenter&apos;s machine, with Northwind&apos;s admin wallet and its imported key card: schedule a payout change. Northwind&apos;s site shows the notice on the right.</p>
            <div><ButtonLink href="/merchant/payout" external>Open the merchant console</ButtonLink></div>
          </div>
        )}
        {firstOpen === -1 && book && (
          <ResultCard written={book.cheques.length}
            cashed={book.cheques.filter(c => c.status === "CASHED").length}
            cancelled={book.cheques.filter(c => c.status === "CANCELLED").length}
            blocked={blocked}
            heldDisplay={held.data !== undefined ? formatUnits(held.data as bigint, 6) : null} />
        )}
      </section>

      <section aria-label="Northwind Hosting's site" className="min-w-0 lg:sticky" style={{ top: 16 }}>
        {nw.data ? <NorthwindPanel status={nw.data} now={now || undefined} />
          : <div className="nw-root"><p className="nw-muted flex items-center gap-2">{nw.error ? "status unavailable, retrying…" : <><Spinner />loading…</>}</p></div>}
      </section>
    </div>
  );
}
