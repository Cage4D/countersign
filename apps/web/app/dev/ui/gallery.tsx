"use client";
/**
 * Every component in every state, mirroring docs/design-system/gallery.html. Sample data only: these are
 * fixtures (fake hashes, a throwaway payer), never shown outside /dev/ui.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { chequeBook, CHEQUE_STATUSES, type ChequeView, type DemoMerchantStatus, type DrillResponse, type ReceiptResponse } from "@chequebook/shared";
import {
  AddressChip, Button, ChequeCard, ChequeRow, Countdown, DomainBadge, DrillPanel, DustMaterialize, ErrorCallout, KeyCard,
  KeyCardUnlockDialog, NorthwindPanel, SealSets, NoticeBanner, ReceiptCard, ResultCard, SealBadge, StatusChip, StepTracker, TopBarView,
  TxLink, TypedLabel, WrongPassphraseError, type DrillState,
} from "@/components/index.ts";
import { ApiError } from "@/lib/api.ts";
import ButtonMetallicDemo from "@/components/ui/button-metallic-demo.tsx";

const PAYER = "0x7a3f00000000000000000000000000000000c91e" as const;
const PAYOUT = "0x3fa10000000000000000000000000000000009c0e".slice(0, 42);
const NEW_PAYOUT = "0x5be2000000000000000000000000000000000d704".slice(0, 42);
const HASH_A = "0x9c41b7e2d05f8a3c6e19f472ab08d5c3e7716b2f94a0c8de5b31f6a2047ce07a";
const HASH_B = "0x2b77e0c4519ad3f86e0b2c9174fe35a8d6c01b4e9f723a5d80c6e14b97f3a118";
const TX = "0x91c4aa00000000000000000000000000000000000000000000000000000007be2".slice(0, 66);
const TX2 = "0x0ad7bb0000000000000000000000000000000000000000000000000000000031f9".slice(0, 66);

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section style={{ marginBottom: 40 }} aria-labelledby={`s-${name}`}>
      <h2 id={`s-${name}`} className="cb-coord" style={{ margin: "0 0 12px" }}>{name.toUpperCase()}</h2>
      <div style={{ border: "1px solid var(--line)", padding: 24, background: "var(--canvas)" }}>{children}</div>
    </section>
  );
}
const Row = ({ children, gap = 12 }: { children: ReactNode; gap?: number }) =>
  <div style={{ display: "flex", gap, flexWrap: "wrap", alignItems: "center" }}>{children}</div>;

/** Sample data is built from the current time, so render it after mount only (no server/client mismatch). */
export function Gallery() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <GalleryInner /> : null;
}

function GalleryInner() {
  const start = useMemo(() => BigInt(Math.floor(Date.now() / 1000) + 30), []);
  const book = useMemo(() => chequeBook(1n, { amount: 500_000n, interval: 120n, count: 3, cashWindow: 300n }, PAYER, start), [start]);
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();

  const rows: ChequeView[] = book.map((c, i) => ({
    i: c.i, nonce: c.nonce, status: (["CASHED", "BOUNCED", "UPCOMING"] as const)[i], amount: "500000", amountDisplay: "0.50",
    validAfter: c.validAfter.toString(), validBefore: c.validBefore.toString(), dueAt: iso(Number(c.validAfter) * 1000), expiresAt: iso(Number(c.validBefore) * 1000),
    attempts: i === 1 ? 2 : i === 0 ? 1 : 0, nextAttemptAt: i === 1 ? iso(now + 60_000) : null,
    cashTx: i === 0 ? TX as `0x${string}` : null, cashTxUrl: null, cancelTx: null, cancelTxUrl: null,
    lastBounceTx: i === 1 ? TX2 as `0x${string}` : null, lastBounceTxUrl: null, lastRevert: null,
  }));

  const [signed, setSigned] = useState(true);
  const [dialogErr, setDialogErr] = useState(false);
  const [drill, setDrill] = useState<DrillState>({ phase: "done", result: DRILL });
  const [step, setStep] = useState(2);

  return (
    <div className="cb-root" style={{ minHeight: "100dvh", padding: 48 }}>
      <h1 className="cb-display-l" style={{ marginBottom: 8 }}>Countersign Design System</h1>
      <p className="cb-muted" style={{ margin: "0 0 40px" }}>React wrappers over docs/design-system, with sample data.</p>

      <Section name="AddressChip"><Row><AddressChip address={PAYER} /><AddressChip address={PAYOUT} explorer={false} /></Row></Section>

      <Section name="Button">
        <Row>
          <Button variant="primary">Write 3 cheques</Button>
          <Button>Get test funds</Button>
          <Button variant="ghost">Resume</Button>
          <Button variant="primary" busy>Signing cheque 2 of 3</Button>
          <Button size="sm">Cancel</Button>
        </Row>
      </Section>

      <Section name="ChequeCard">
        <div className="cb-grid" style={{ padding: 32, margin: -24, display: "flex", flexDirection: "column", gap: 24, alignItems: "flex-start" }}>
          <ChequeCard cheque={book[0]} count={3} payee="Northwind Hosting" amountDisplay="0.50" />
          <Row gap={16}>
            <ChequeCard cheque={book[1]} count={3} payee="Northwind Hosting" amountDisplay="0.50" variant="mini" />
            <ChequeCard cheque={book[2]} count={3} payee="Northwind Hosting" amountDisplay="0.50" variant="mini" state="ghost" />
            <ChequeCard cheque={book[2]} count={3} payee="Northwind Hosting" amountDisplay="0.50" variant="mini" state="void" />
          </Row>
        </div>
      </Section>

      <Section name="ChequeRow">
        <div aria-live="polite">
          {rows.map(r => <ChequeRow key={r.i} cheque={r} count={3} payee="Northwind Hosting" receiptHref="#" onCancel={() => {}} now={now} />)}
        </div>
        <p className="cb-muted" style={{ margin: "12px 0 0" }}>Free: we submit it for you.</p>
      </Section>

      <Section name="Countdown">
        <Row gap={40}>
          <Countdown target={new Date(now + 28_000)} size="lg" coord="CHEQUE 1 DUE IN" zeroMessage="Cheque 1 can be cashed now" />
          <Countdown target={new Date(now + 114_000)} size="lg" coord="PAYOUT CHANGE ACTIVE IN" />
          <Countdown target={new Date(now + 5 * 3600_000)} />
        </Row>
      </Section>

      <Section name="DomainBadge"><Row><DomainBadge domain="northwind.host" verified /><span className="cb-muted">(unverified renders nothing)</span><DomainBadge domain="fake.example" verified={false} /></Row></Section>

      <Section name="DrillPanel">
        <Row>
          {(["idle", "running", "done", "error"] as const).map(p => (
            <Button key={p} size="sm" variant="ghost" aria-pressed={drill.phase === p}
              onClick={() => setDrill(p === "done" ? { phase: "done", result: DRILL } : p === "error" ? { phase: "error", error: new ApiError("RATE_LIMITED", "", 429) } : { phase: p })}>{p}</Button>
          ))}
        </Row>
        <div style={{ marginTop: 16 }}><DrillPanel state={drill} onRun={() => setDrill({ phase: "running" })} /></div>
      </Section>

      <Section name="DustMaterialize">
        <div style={{ display: "flex", flexDirection: "column", gap: 16, overflow: "hidden", padding: "0 0 0 8px" }}>
          <TypedLabel caret={!signed}>{signed ? "Cheque 2 of 3 signed" : "Signing cheque 2 of 3"}</TypedLabel>
          <DustMaterialize play={signed}>
            <ChequeCard cheque={book[1]} count={3} payee="Northwind Hosting" amountDisplay="0.50" state={signed ? "signed" : "ghost"} />
          </DustMaterialize>
          <Row>
            <Button size="sm" onClick={() => { setSigned(false); setTimeout(() => setSigned(true), 700); }}>Replay (simulates a signature after 700 ms)</Button>
          </Row>
        </div>
      </Section>

      <Section name="ErrorCallout">
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <ErrorCallout error={new ApiError("INVALID_SIGNATURE", "", 400)} action={<Button size="sm">Switch to Aevum</Button>} />
          <ErrorCallout tone="neutral" message="Cancelled. Your 2 signed cheques are kept until you leave this page." action={<Button size="sm">Resume</Button>} />
        </div>
      </Section>

      <Section name="MetallicButton (components/ui; every primary Button/ButtonLink renders it)"><ButtonMetallicDemo /></Section>
      <Section name="SealSets (home hero: plays once on view; Replay under the stage; hover or tap for the attack)"><div style={{ maxWidth: 620 }}><SealSets pqKeyHash={HASH_A} /></div></Section>
      <Section name="KeyCard"><Row gap={24}><KeyCard pqKeyHash={HASH_A} label="Northwind Hosting" /><KeyCard pqKeyHash={HASH_B} label="New key (rotation)" /></Row></Section>

      <Section name="KeyCardUnlockDialog">
        <div className="cb-grid" style={{ padding: 24, margin: -24 }}>
          <KeyCardUnlockDialog inline open pqKeyHash={HASH_A} onClose={() => {}}
            onUnlock={async () => { await new Promise(r => setTimeout(r, 600)); setDialogErr(true); throw new WrongPassphraseError(); }}>
            To schedule the payout change to <span style={{ fontFamily: "var(--font-mono)", color: "var(--ink)" }}>0x5Be2…D704</span>. Takes effect 2 min after mining; customers are notified.
          </KeyCardUnlockDialog>
          {dialogErr && <p className="cb-muted">(Any passphrase shows the wrong-passphrase state here.)</p>}
        </div>
      </Section>

      <Section name="NorthwindPanel"><NorthwindPanel status={northwind(now)} now={now} /></Section>

      <Section name="NoticeBanner">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <NoticeBanner title="Northwind is changing where your cheques pay" action={<Button size="sm">Cancel my remaining cheques</Button>}>
            New payout <b style={{ fontFamily: "var(--font-mono)" }}>0x5Be2…D704</b>, effective <b>14:11</b>, signed with their post-quantum key. You can cancel your remaining cheques before then.
          </NoticeBanner>
          <NoticeBanner variant="warn" title="Top up before 8 Dec, 14:02">Your balance is below cheque 1. It will bounce, then be retried.</NoticeBanner>
        </div>
      </Section>

      <Section name="ReceiptCard"><div className="cb-grid" style={{ padding: 32, margin: -24 }}><ReceiptCard receipt={RECEIPT} /></div></Section>

      <Section name="ResultCard"><ResultCard cashed={1} cancelled={1} blocked={1} written={3} heldDisplay="0" /></Section>

      <Section name="SealBadge">
        <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start", paddingBottom: 56 }}>
          <SealBadge pqKeyHash={HASH_A} sealTxUrl="#" merchantName="Northwind" routeDelaySec={120} />
          <span className="cb-muted">Hover or focus it for the tooltip.</span>
        </div>
      </Section>

      <Section name="StatusChip"><Row gap={10}><span aria-live="polite" style={{ display: "contents" }}>{CHEQUE_STATUSES.map(s => <StatusChip key={s} status={s} />)}</span></Row></Section>

      <Section name="StepTracker">
        <Row><Button size="sm" variant="ghost" onClick={() => setStep(s => Math.max(0, s - 1))}>Back</Button><Button size="sm" variant="ghost" onClick={() => setStep(s => Math.min(6, s + 1))}>Advance</Button></Row>
        <div style={{ marginTop: 16 }}><StepTracker current={step} /></div>
      </Section>

      <Section name="TopBar">
        <div style={{ margin: -24, display: "flex", flexDirection: "column", gap: 16 }}>
          <TopBarView network="ok" address={PAYER} current="/books" />
          <TopBarView network="wrong" address={PAYER} hideLinks />
          <TopBarView network="disconnected" />
        </div>
      </Section>

      <Section name="TxLink"><Row gap={24}><TxLink hash={TX} gas="3912448" /><TxLink hash={TX2} gas="pending" /></Row></Section>
    </div>
  );
}

const DRILL: DrillResponse = {
  merchantId: 1, attacker: "0xa77a000000000000000000000000000000000001", payoutUnchanged: true,
  results: [
    { attack: "forged-pq-signature", txHash: "0x4e1a00000000000000000000000000000000000000000000000000000000009bc" as `0x${string}`, status: "reverted", revertError: "BadPQSignature", gasUsed: "3912448" },
    { attack: "replayed-pq-signature", txHash: "0x8c0300000000000000000000000000000000000000000000000000000000f2d6" as `0x${string}`, status: "reverted", revertError: "BadPQSignature", gasUsed: "3904117", replayOf: "0x77d200000000000000000000000000000000000000000000000000000000a5e0" as `0x${string}`, replayOfUrl: "#" },
  ],
};

const RECEIPT: ReceiptResponse = {
  id: `${TX}:3`, event: "ChequeCashed", args: { planId: "1", from: PAYER, i: "0", amount: "500000", payout: PAYOUT },
  amountDisplay: "0.50", txHash: TX as `0x${string}`, blockNumber: "4812334", timestamp: "2026-12-08T14:02:41Z", confirmations: "12", explorerUrl: "#",
  plan: { id: 1, merchantId: 1, name: "VPS", amount: "500000", amountDisplay: "0.50", interval: 120, count: 3, cashWindow: 300, active: true, createTx: null },
  merchant: { id: 1, name: "Northwind Hosting", domain: "northwind.host", domainVerified: true, payout: PAYOUT as `0x${string}`, payoutUrl: "#", pqSealed: true, pqKeyHash: HASH_A, sealTx: null, sealTxUrl: "#", pendingChange: null },
};

const northwind = (now: number): DemoMerchantStatus => ({
  merchantId: 1, configured: true, activeUntil: new Date(now + 120_000).toISOString(),
  routeNotice: { kind: "scheduled", newPayout: NEW_PAYOUT as `0x${string}`, activeAt: new Date(now + 540_000).toISOString(), txHash: TX2 as `0x${string}` },
  lastEvents: [
    { id: "e3", type: "cheque.cashed", verified: true, receivedAt: new Date(now - 20_000).toISOString(), data: { index: 0, amountDisplay: "0.50", txHash: TX, explorerUrl: "#" } },
    { id: "e2", type: "route.change_scheduled", verified: true, receivedAt: new Date(now - 52_000).toISOString(), data: { newPayout: NEW_PAYOUT, activeAt: new Date(now + 540_000).toISOString(), txHash: TX2, explorerUrl: "#" } },
  ],
});
