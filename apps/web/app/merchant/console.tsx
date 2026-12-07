"use client";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { Button, ErrorCallout, KeyCard } from "@/components/index.ts";
import { Stage } from "@/components/Stage.tsx";
import { Spinner } from "@/components/icons.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { describeError } from "@/lib/errors.ts";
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
        <Stage coord="KEY CARD · ML-DSA-65">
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
        {TABS.map(t => (
          <Link key={t.id} href={t.href} aria-current={t.id === section ? "page" : undefined}
            className={`cb-btn cb-btn--sm ${t.id === section ? "" : "cb-btn--ghost"}`}>{t.label}</Link>
        ))}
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
