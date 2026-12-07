"use client";
import { useEffect, useRef } from "react";
import { IconCircleCheck, IconShieldX } from "@tabler/icons-react";
import type { DemoMerchantEvent } from "@chequebook/shared";
import { ChequeCard, ChequeRow, KeyCard, SealBadge, SealSets, StatusChip, TxLink } from "@/components/index.ts";
import { Icon, Spinner } from "@/components/icons.tsx";
import { relative, shortDateTime } from "@/lib/format.ts";
import { useApiConfig, useDemoMerchantStatus, useMerchantPublic } from "@/lib/queries.ts";
import { SAMPLE_AMOUNT, SAMPLE_PAYEE, SAMPLE_PQ_HASH, sampleCheques } from "@/lib/samples.ts";
import { useNow } from "@/lib/use-now.ts";

/** The hero: SealSets with Northwind's real key fingerprint (a fixed sample until it loads, or if it can't). */
export function HeroScene() {
  const nw = useMerchantPublic(1);
  return <SealSets pqKeyHash={nw.data?.pqKeyHash ?? SAMPLE_PQ_HASH} />;
}

/**
 * The tiles' one entrance: if the list starts below the fold, hide it (instantly, off screen) and play the wave the
 * first time it scrolls in. Already on screen at load, or reduced motion: nothing happens, so nothing flashes.
 * Once per page load. The tiles stay in the DOM and clickable throughout.
 */
/** The wave plays once the list's top is this far above the fold (matches the observer's bottom margin). */
const WAVE_LINE = 0.12;

function useWaveEntrance() {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let io: IntersectionObserver | null = null, raf = 0, gone = false;
    const last = list.lastElementChild;
    const landed = (e: TransitionEvent) => {
      if (e.target !== last || e.propertyName !== "opacity") return;
      delete list.dataset.wave;
      list.removeEventListener("transitionend", landed);
    };
    // Decide once fonts and the hero above have settled (the hero grows a little after first paint), so the check
    // sees where the list really sits. Already past the play line: leave it alone.
    document.fonts.ready.then(() => { raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => {
      if (gone || list.getBoundingClientRect().top < innerHeight * (1 - WAVE_LINE)) return;
      list.dataset.wave = "pending";
      io = new IntersectionObserver(([e]) => {
        if (!e?.isIntersecting) return;
        io?.disconnect();
        list.addEventListener("transitionend", landed);
        list.dataset.wave = "play";
      }, { rootMargin: `0px 0px -${WAVE_LINE * 100}% 0px` });
      io.observe(list);
    }); }); });
    return () => { gone = true; cancelAnimationFrame(raf); io?.disconnect(); list.removeEventListener("transitionend", landed); delete list.dataset.wave; };
  }, []);
  return ref;
}

/** Four tiles built from the real components, fed sample data. Times are local, so they render after mount. */
export function HowItWorks() {
  const now = useNow(30_000);
  const tiles = useWaveEntrance();
  const base = now ? Math.ceil(now / 3_600_000) * 3_600_000 : 0;
  const book = base ? sampleCheques(base, ["UPCOMING", "UPCOMING", "UPCOMING"]) : [];
  const rows = base ? sampleCheques(now - 8 * 60_000, ["CASHED", "CANCELLED", "UPCOMING"], 360) : [];
  return (
    <section className="flex flex-col gap-6" aria-labelledby="how-title">
      <header className="flex flex-col gap-2">
        <span className="cb-coord">HOW IT WORKS · SAMPLE DATA</span>
        <h2 id="how-title" className="cb-display-l" style={{ margin: 0 }}>Four steps, all on-chain.</h2>
      </header>
      <ol className="cb-tiles" ref={tiles}>
        <Tile n="01" title="Write the book" body="Sign every cheque up front in your wallet. Each one is dated, and only the registry can cash it.">
          {base ? (
            <div className="flex flex-col gap-3">
              <div className="cb-minis" style={{ justifyContent: "flex-start" }}>
                {book.map(c => <ChequeCard key={c.i} cheque={c} count={3} payee={SAMPLE_PAYEE} amountDisplay={SAMPLE_AMOUNT} variant="mini" decorative />)}
              </div>
              <ul className="cb-tile__list">
                {book.map(c => <li key={c.i}><span className="cb-muted">Cheque {c.i + 1}</span><span>{shortDateTime(c.dueAt)}</span></li>)}
              </ul>
            </div>
          ) : <TileSkeleton />}
        </Tile>
        <Tile n="02" title="It pays on schedule" body="Each cheque cashes on its date. Cancel any future one for free; we submit it for you.">
          {base ? (
            <div className="cb-tile__rows">
              {rows.map(c => <ChequeRow key={c.i} cheque={c} count={3} payee={SAMPLE_PAYEE} now={now} />)}
            </div>
          ) : <TileSkeleton />}
        </Tile>
        <Tile n="03" title="A stolen key can't redirect it" body="The Q-Day drill hands an attacker the merchant's wallet. Both attacks are mined, and both revert.">
          <div className="flex flex-col gap-2">
            <Attack name="Forged post-quantum signature" meta="Mined ✓ · Reverted: BadPQSignature" />
            <Attack name="Replayed old signature" meta="Mined ✓ · Reverted: PQDeadlinePassed" />
            <div className="cb-tile__verdict"><Icon as={IconCircleCheck} /><span>Payout unchanged</span></div>
          </div>
        </Tile>
        <Tile n="04" title="Sealed by the key card" body="Only the merchant's ML-DSA-65 key card can move the payout, after a delay customers are told about.">
          <div className="flex flex-col items-start gap-3">
            <div style={{ width: "100%", maxWidth: 260 }}><KeyCard pqKeyHash={SAMPLE_PQ_HASH} label={SAMPLE_PAYEE} status="Example" /></div>
            <SealBadge />
          </div>
        </Tile>
      </ol>
    </section>
  );
}

function Tile({ n, title, body, children }: { n: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <li className="cb-tile">
      <span className="cb-coord">{n}</span>
      <h3 className="t-heading" style={{ margin: 0 }}>{title}</h3>
      <p className="cb-muted" style={{ margin: 0, fontSize: 14 }}>{body}</p>
      <div className="cb-tile__demo" aria-hidden="true">{children}</div>
    </li>
  );
}

function TileSkeleton() {
  return <div style={{ minHeight: 140 }} />;
}

function Attack({ name, meta }: { name: string; meta: string }) {
  return (
    <div className="cb-attack cb-gloss--attack">
      <Icon as={IconShieldX} />
      <div><div className="cb-attack__name">{name}</div><div className="cb-attack__meta">{meta}</div></div>
      <span />
    </div>
  );
}

const EVENT_NAMES: Record<string, string> = {
  "cheque.cashed": "Cheque cashed", "cheque.cancelled": "Cheque cancelled", "cheque.bounced": "Cheque bounced",
  "route.change_scheduled": "Payout change scheduled", "route.changed": "Payout changed", "route.change_cancelled": "Payout change cancelled",
  ping: "Webhook test",
};
const EVENT_STATUS = { "cheque.cashed": "CASHED", "cheque.cancelled": "CANCELLED", "cheque.bounced": "BOUNCED" } as const;

/** The last few webhooks Northwind received: live proof the system is running. */
export function RecentActivity() {
  const config = useApiConfig();
  const q = useDemoMerchantStatus(config.data?.demoMode === true);
  const now = useNow(5_000);
  const events = (q.data?.lastEvents ?? []).slice().sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 5);
  // Rows that arrive after the first load slide in; the first batch just appears.
  const known = useRef<Set<string> | null>(null);
  const fresh = known.current ? new Set(events.filter(e => !known.current!.has(e.id)).map(e => e.id)) : new Set<string>();
  useEffect(() => { if (q.data) known.current = new Set([...(known.current ?? []), ...q.data.lastEvents.map(e => e.id)]); }, [q.data]);
  return (
    <section className="cb-box flex flex-col gap-3" aria-labelledby="activity-title">
      <span className="cb-box__coord cb-coord">LIVE · NORTHWIND HOSTING</span>
      <h2 id="activity-title" className="t-heading" style={{ margin: 0 }}>Recent activity</h2>
      {config.data && !config.data.demoMode ? <p className="cb-muted" style={{ margin: 0 }}>Live activity shows on the demo deployment.</p>
        : !q.data || !now ? <p className="cb-muted flex items-center gap-2" style={{ margin: 0 }}>{q.error ? "Activity unavailable, retrying…" : <><Spinner />Listening…</>}</p>
        : !events.length ? <p className="cb-muted" style={{ margin: 0 }}>Nothing yet. Write a book on the demo plan and it appears here.</p>
        : (
          <ul className="cb-activity" aria-live="polite">
            {events.map(e => <ActivityRow key={e.id} e={e} now={now} fresh={fresh.has(e.id)} />)}
          </ul>
        )}
    </section>
  );
}

function ActivityRow({ e, now, fresh }: { e: DemoMerchantEvent; now: number; fresh: boolean }) {
  const d = e.data ?? {};
  const status = EVENT_STATUS[e.type as keyof typeof EVENT_STATUS];
  return (
    <li className={fresh ? "cb-activity__row is-new" : "cb-activity__row"}>
      <span className="cb-muted cb-activity__when">{relative(new Date(e.receivedAt).getTime(), now)}</span>
      <span className="cb-activity__what">
        {status ? <StatusChip status={status} /> : null}
        <span>{status ? (d.index != null ? `Cheque ${Number(d.index) + 1}` : "") : EVENT_NAMES[e.type] ?? e.type}</span>
      </span>
      <span className="t-mono-data">{d.amountDisplay ? `${d.amountDisplay} tUSD8` : ""}</span>
      <span>{d.txHash ? <TxLink hash={d.txHash} href={d.explorerUrl} /> : null}</span>
    </li>
  );
}
