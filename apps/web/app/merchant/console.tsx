"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { Button, ErrorCallout, KeyCard } from "@/components/index.ts";
import { Stage } from "@/components/Stage.tsx";
import { Spinner } from "@/components/icons.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { describeError } from "@/lib/errors.ts";
import { pillBlur } from "@/lib/motion-tokens.ts";
import { keycard } from "@/lib/keycard/client.ts";
import { useMe, type Me } from "@/lib/merchant.tsx";
import { SAMPLE_PQ_HASH } from "@/lib/samples.ts";
import { useSignIn, useSignOut } from "@/lib/session.ts";
import { useWallet } from "@/lib/wallet.ts";
import { Onboarding } from "./onboarding.tsx";

export type Section = "overview" | "plans" | "payout" | "webhooks" | "settings";
const TABS: { id: Section; href: string; label: string }[] = [
  { id: "overview", href: "/merchant", label: "Overview" },
  { id: "plans", href: "/merchant/plans", label: "Plans" },
  { id: "payout", href: "/merchant/payout", label: "Payout" },
  { id: "webhooks", href: "/merchant/webhooks", label: "Webhooks" },
  { id: "settings", href: "/merchant/settings", label: "Settings" },
];

/**
 * Where the nav's pill was when a tab was clicked. Each section is its own route, so the nav remounts on the next page:
 * it reads this to slide from the old tab to the new one. Module scope survives client navigation; it's only used
 * within a few seconds of a pointer click, so arriving from elsewhere (or by keyboard) just shows the pill in place.
 */
let handoff: { x: number; w: number; at: number } | null = null;

/**
 * The section tabs as the segmented pill (globals.css .cb-seg--fit): the dark rim-lit pill sits under the current
 * section and slides to the next one on a click, resizing to fit it, with the same blur as the key card switch.
 * Keyboard (Enter on a focused tab) and reduced motion: no slide. First visit: no motion.
 */
function SectionNav({ section }: { section: Section }) {
  const track = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const t = track.current, p = pill.current;
    if (!t || !p) return;
    const set = (r: { x: number; w: number }) => { p.style.setProperty("--seg-x", `${r.x}px`); p.style.setProperty("--seg-w", `${r.w}px`); };
    const current = () => {
      const a = t.querySelector<HTMLElement>('[aria-current="page"]');
      return a ? { x: a.offsetLeft, w: a.offsetWidth } : null;
    };
    const to = current();
    if (!to) return;
    const from = handoff && performance.now() - handoff.at < 3000 ? handoff : null;
    handoff = null;
    if (from && (from.x !== to.x || from.w !== to.w) && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Start where the last page's pill was, commit that, then arm the transition and move.
      delete t.dataset.ready;
      set(from);
      void p.offsetWidth;
      t.dataset.ready = "";
      set(to);
      pillBlur(p);
    } else {
      set(to);
    }
    let r = requestAnimationFrame(() => { t.dataset.ready = ""; });
    // Fonts settling or the window resizing: follow the tab without animating.
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) { first = false; return; }
      const now = current();
      if (!now) return;
      t.dataset.instant = "";
      set(now);
      cancelAnimationFrame(r);
      r = requestAnimationFrame(() => { delete t.dataset.instant; });
    });
    ro.observe(t);
    return () => { ro.disconnect(); cancelAnimationFrame(r); };
  }, [section]);

  // On a phone the tabs scroll sideways: keep the current one in view, and fade whichever edge has more tabs
  // past it (data-more), so "Settings" off to the right is visibly there.
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const a = t.querySelector<HTMLElement>('[aria-current="page"]');
    if (a && (a.offsetLeft < t.scrollLeft || a.offsetLeft + a.offsetWidth > t.scrollLeft + t.clientWidth)) t.scrollLeft = a.offsetLeft - 8;
    const mark = () => {
      const more = [t.scrollLeft > 1 && "start", t.scrollLeft + t.clientWidth < t.scrollWidth - 1 && "end"].filter(Boolean).join(" ");
      if (more) t.dataset.more = more; else delete t.dataset.more;
    };
    mark();
    t.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    return () => { t.removeEventListener("scroll", mark); window.removeEventListener("resize", mark); };
  }, [section]);

  return (
    <div ref={track} className="cb-seg cb-seg--fit">
      <span ref={pill} className="cb-seg__pill" aria-hidden="true" />
      {TABS.map(tab => (
        <Link key={tab.id} href={tab.href} aria-current={tab.id === section ? "page" : undefined} className="cb-seg__opt"
          onClick={e => {
            const p = pill.current;
            if (tab.id === section || e.detail === 0 || !p) return; // keyboard (or the current tab): no slide
            const x = parseFloat(p.style.getPropertyValue("--seg-x")), w = parseFloat(p.style.getPropertyValue("--seg-w"));
            if (Number.isFinite(x) && Number.isFinite(w)) handoff = { x, w, at: performance.now() };
          }}>{tab.label}</Link>
      ))}
    </div>
  );
}

/** Every /merchant page: wallet → SIWE → onboarding or the dashboard section. A 401 anywhere drops back to sign-in. */
export function MerchantConsole({ section, children }: { section: Section; children: (me: Me) => ReactNode }) {
  const w = useWallet();
  return (
    <div className="cb-page cb-page--wide" style={{ gap: "var(--space-6)" }}>
      <header className="flex flex-col gap-1">
        <span className="cb-coord">MERCHANT CONSOLE</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>Merchant console</h1>
      </header>
      {w.onAevum ? <Gate section={section}>{children}</Gate>
        : <SignedOut><WalletPrompt why="Connect the wallet that administers your merchant account.">{null}</WalletPrompt></SignedOut>}
    </div>
  );
}

/** Before sign-in: the step on the left, and what you're signing in to on the right (a sample key card). */
function SignedOut({ children }: { children: ReactNode }) {
  return (
    <div className="cb-split cb-split--even">
      <div className="flex flex-col gap-6">
        <p className="t-body" style={{ margin: 0, maxWidth: 480 }}>
          Run your plans, see every cheque book, and move your payout with a post-quantum key card that never leaves this browser.
        </p>
        {children}
      </div>
      <div className="flex flex-col gap-3">
        <Stage coord="KEY CARD · ML-DSA-65" className="cb-tilt-stage">
          <div style={{ width: "100%", maxWidth: 340 }}>
            <KeyCard pqKeyHash={SAMPLE_PQ_HASH} label="Your business" status="Example · not a real key" />
          </div>
        </Stage>
        <p className="cb-muted" style={{ margin: 0, fontSize: 14 }}>Your key card will look like this. Its pattern is drawn from your key&apos;s fingerprint.</p>
      </div>
    </div>
  );
}

function Gate({ section, children }: { section: Section; children: (me: Me) => ReactNode }) {
  const { address } = useAccount();
  const me = useMe();
  const signIn = useSignIn();
  const signOut = useSignOut();

  // Lock any unlocked key card when the admin wallet changes or signs out.
  useEffect(() => { void keycard.lock().catch(() => {}); }, [address]);

  if (me.isPending) return <p className="cb-muted flex items-center gap-2"><Spinner />Checking your session…</p>;
  if (me.error) return <ErrorCallout error={me.error} action={<Button size="sm" onClick={() => me.refetch()}>Try again</Button>} />;

  if (me.data.state === "signed-out") {
    const rejected = signIn.error && describeError(signIn.error).code === "USER_REJECTED";
    return (
      <SignedOut>
      <section className="flex flex-col gap-4">
        <p className="cb-muted" style={{ margin: 0 }}>Sign a message to prove you hold this wallet. It costs nothing and sends no transaction.</p>
        <div>
          <Button variant="primary" busy={signIn.isPending} onClick={() => signIn.mutate(undefined, { onSuccess: () => me.refetch() })}>
            {signIn.isPending ? "Waiting for your wallet…" : "Sign in"}
          </Button>
        </div>
        {signIn.error && (rejected ? <ErrorCallout tone="neutral" message="Cancelled. Sign in when you're ready." /> : <ErrorCallout error={signIn.error} />)}
      </section>
      </SignedOut>
    );
  }

  const out = (
    <Button variant="ghost" size="sm" busy={signOut.isPending} onClick={() => signOut.mutate(undefined, { onSettled: () => { void keycard.lock().catch(() => {}); void me.refetch(); } })}>Sign out</Button>
  );

  if (me.data.state === "not-merchant") {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="cb-muted" style={{ margin: 0 }}>This wallet hasn&apos;t registered a merchant yet. Three steps: your business, your key card, one transaction.</p>
          {out}
        </div>
        <Onboarding admin={address!} />
      </>
    );
  }

  const m = me.data.me;
  const otherWallet = address && m.admin.toLowerCase() !== address.toLowerCase();
  return (
    <>
      <nav aria-label="Dashboard sections" className="flex flex-wrap items-center gap-2" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
        <SectionNav section={section} />
        <span style={{ flex: 1 }} />
        <span className="cb-muted" style={{ fontSize: 13 }}>{m.name}</span>
        {out}
      </nav>
      {otherWallet
        ? <ErrorCallout tone="neutral" message="Your wallet changed since you signed in. Sign out and sign in with this wallet." action={out} />
        : children(m)}
    </>
  );
}
