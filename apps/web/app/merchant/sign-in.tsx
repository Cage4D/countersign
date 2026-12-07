"use client";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { aevum, type MerchantPublic } from "@chequebook/shared";
import { AddressChip, Button, ErrorCallout, SealBadge } from "@/components/index.ts";
import { api, isApiError } from "@/lib/api.ts";
import { describeError } from "@/lib/errors.ts";
import { useSignIn, useSignOut } from "@/lib/session.ts";

type Me = MerchantPublic & { admin: `0x${string}`; webhook: { url: string | null; configured: boolean } };

/** FE-0: SIWE sign-in and sign-out. Onboarding and the dashboard arrive in FE-2. */
export function MerchantSignIn() {
  const { address, chainId, status } = useAccount();
  const { connect, connectors, isPending: connecting } = useConnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const signIn = useSignIn();
  const signOut = useSignOut();

  // The session lives in the httpOnly cookie; /merchants/me tells us whether it's valid.
  const me = useQuery({
    queryKey: ["me", address],
    queryFn: async () => {
      try { return { state: "merchant" as const, me: await api<Me>("/merchants/me") }; }
      catch (e) {
        if (isApiError(e, "UNAUTHORIZED")) return { state: "signed-out" as const };
        if (isApiError(e, "NOT_MERCHANT", "MERCHANT_NOT_FOUND")) return { state: "not-merchant" as const };
        throw e;
      }
    },
    enabled: status === "connected",
  });

  const connected = status === "connected";
  const wrongChain = connected && chainId !== aevum.id;
  const session = me.data;
  const signedIn = session && session.state !== "signed-out";
  const sameWallet = session?.state !== "merchant" || session.me.admin.toLowerCase() === address?.toLowerCase();

  const afterSignIn = () => me.refetch();
  const rejected = signIn.error && describeError(signIn.error).code === "USER_REJECTED";

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 24, background: "var(--canvas)", padding: "24px 0" }}>
      <h1 className="cb-display-l">Merchant console</h1>

      {!connected && (
        <>
          <p className="cb-muted" style={{ margin: 0 }}>Connect the wallet that administers your merchant account.</p>
          <div><Button variant="primary" busy={connecting} onClick={() => connectors[0] && connect({ connector: connectors[0], chainId: aevum.id })}>Connect wallet</Button></div>
        </>
      )}

      {wrongChain && (
        <ErrorCallout message="Your wallet is on another network. Switch to Aevum (44005) to sign in."
          action={<Button size="sm" busy={switching} onClick={() => switchChain({ chainId: aevum.id })}>Switch to Aevum</Button>} />
      )}

      {connected && !wrongChain && !signedIn && (
        <>
          <p className="cb-muted" style={{ margin: 0 }}>Sign a message to prove you hold this wallet. It costs nothing and sends no transaction.</p>
          <div>
            <Button variant="primary" busy={signIn.isPending} onClick={() => signIn.mutate(undefined, { onSuccess: afterSignIn })}>
              {signIn.isPending ? "Waiting for your wallet…" : "Sign in"}
            </Button>
          </div>
          {signIn.error && (rejected
            ? <ErrorCallout tone="neutral" message="Cancelled. Sign in when you're ready." />
            : <ErrorCallout error={signIn.error} />)}
        </>
      )}

      {me.error && <ErrorCallout error={me.error} />}

      {connected && signedIn && (
        <div className="cb-box" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span className="cb-box__coord cb-coord">SIGNED IN</span>
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span className="cb-muted">Admin</span>
            <AddressChip address={session.state === "merchant" ? session.me.admin : address!} label="admin address" />
          </div>
          {session.state === "merchant" ? (
            <>
              <p className="cb-heading">{session.me.name}</p>
              <div><SealBadge pqKeyHash={session.me.pqKeyHash} sealTxUrl={session.me.sealTxUrl} /></div>
              {!sameWallet && <ErrorCallout tone="neutral" message="Your wallet changed since you signed in. Sign out and sign in with this wallet." />}
            </>
          ) : (
            <p className="cb-muted" style={{ margin: 0 }}>This wallet hasn&apos;t registered a merchant yet. Registration with your key card opens in the next release.</p>
          )}
          <div><Button variant="ghost" busy={signOut.isPending} onClick={() => signOut.mutate(undefined, { onSettled: () => me.refetch() })}>Sign out</Button></div>
        </div>
      )}
    </section>
  );
}
