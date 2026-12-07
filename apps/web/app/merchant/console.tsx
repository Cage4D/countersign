"use client";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { Button, ErrorCallout } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { WalletPrompt } from "@/components/WalletPrompt.tsx";
import { describeError } from "@/lib/errors.ts";
import { keycard } from "@/lib/keycard/client.ts";
import { useMe, type Me } from "@/lib/merchant.tsx";
import { useSignIn, useSignOut } from "@/lib/session.ts";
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
  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-6 px-4 py-10">
      <header className="bg-canvas flex flex-col gap-1">
        <span className="cb-coord">MERCHANT CONSOLE</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>Merchant console</h1>
      </header>
      <WalletPrompt why="Connect the wallet that administers your merchant account.">
        <Gate section={section}>{children}</Gate>
      </WalletPrompt>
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
      <section className="bg-canvas flex flex-col gap-4">
        <p className="cb-muted" style={{ margin: 0 }}>Sign a message to prove you hold this wallet. It costs nothing and sends no transaction.</p>
        <div>
          <Button variant="primary" busy={signIn.isPending} onClick={() => signIn.mutate(undefined, { onSuccess: () => me.refetch() })}>
            {signIn.isPending ? "Waiting for your wallet…" : "Sign in"}
          </Button>
        </div>
        {signIn.error && (rejected ? <ErrorCallout tone="neutral" message="Cancelled. Sign in when you're ready." /> : <ErrorCallout error={signIn.error} />)}
      </section>
    );
  }

  const out = (
    <Button variant="ghost" size="sm" busy={signOut.isPending} onClick={() => signOut.mutate(undefined, { onSettled: () => { void keycard.lock().catch(() => {}); void me.refetch(); } })}>Sign out</Button>
  );

  if (me.data.state === "not-merchant") {
    return (
      <>
        <div className="bg-canvas flex flex-wrap items-center justify-between gap-3">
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
      <nav aria-label="Dashboard sections" className="bg-canvas flex flex-wrap items-center gap-2" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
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
