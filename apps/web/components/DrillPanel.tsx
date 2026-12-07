import { IconCircleCheck, IconKey, IconShieldCheck, IconShieldX } from "@tabler/icons-react";
import type { DrillAttackResult, DrillResponse } from "@chequebook/shared";
import { gasDisplay } from "@/lib/format.ts";
import { Button, ButtonLink } from "./Button.tsx";
import { ErrorCallout } from "./ErrorCallout.tsx";
import { Icon, Spinner } from "./icons.tsx";
import { TxLink } from "./TxLink.tsx";

export type DrillState =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "done"; result: DrillResponse }
  | { phase: "error"; error: unknown };

const NAMES: Record<string, string> = {
  "forged-pq-signature": "Forged post-quantum signature",
  "replayed-pq-signature": "Replayed old signature",
};
const PENDING = [
  { name: "Forging signature…", meta: "Sending the attacker's transaction" },
  { name: "Replaying old signature…", meta: "Waiting for the block" },
];
const attackRed = { color: "var(--attack-text)", borderColor: "var(--attack)" };

function AttackRow({ r }: { r: DrillAttackResult }) {
  const name = NAMES[r.attack] ?? r.attack;
  if (r.status === "skipped" || !r.txHash) {
    return (
      <div className="cb-attack cb-attack--pending">
        <Icon as={IconShieldX} />
        <div><div className="cb-attack__name">{name}</div><div className="cb-attack__meta">Skipped: {r.reason ?? "nothing to replay"}</div></div>
        <span />
      </div>
    );
  }
  const mined = r.status === "reverted" ? `Mined ✓ · Reverted: ${r.revertError}` : r.status === "pending" ? "Sent · waiting for the block" : `Mined · ${r.status}`;
  return (
    <div className="cb-attack cb-gloss--attack">
      <Icon as={IconShieldX} />
      <div>
        <div className="cb-attack__name">{name}</div>
        <div className="cb-attack__meta">
          {mined}
          {r.gasUsed && <> · {gasDisplay(r.gasUsed)}{r.revertError === "BadPQSignature" && <span className="cb-sr"> (the verifier really ran)</span>}</>}
          {r.replayOf && <> · replay of <a href={r.replayOfUrl}>{r.replayOf.slice(0, 6)}…{r.replayOf.slice(-4)}</a></>}
        </div>
      </div>
      <TxLink hash={r.txHash} href={r.explorerUrl} style={attackRed} />
    </div>
  );
}

/** /drill: stolen ECDSA key vs the ML-DSA-65 key card, each attack's mined revert, then the verdict. */
export function DrillPanel({ state, onRun, nextHref = "/merchant/payout" }: { state: DrillState; onRun: () => void; nextHref?: string }) {
  const done = state.phase === "done";
  const verdict = done && state.result.payoutUnchanged;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div className="cb-drill">
        <section className="cb-drill__col cb-drill__col--stolen">
          <span className="cb-drill__kicker cb-drill__kicker--stolen"><Icon as={IconKey} />Stolen everyday key (ECDSA)</span>
          <p className="cb-muted" style={{ margin: 0 }}>An attacker has stolen Northwind&apos;s normal wallet key. They try to redirect every future cheque to themselves.</p>
        </section>
        <section className="cb-drill__col cb-drill__col--pq">
          <span className="cb-drill__kicker cb-drill__kicker--pq"><Icon as={IconShieldCheck} />Post-quantum key card (ML-DSA-65)</span>
          <p className="cb-muted" style={{ margin: 0 }}>Changing where cheques pay needs Northwind&apos;s ML-DSA-65 signature, checked on-chain.</p>
        </section>
      </div>

      <div>
        <Button variant={done ? "outline" : "primary"} onClick={onRun} busy={state.phase === "running"}>
          {state.phase === "running" ? "Running the drill…" : done ? "Run it again" : "Redirect payouts to attacker"}
        </Button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-live="polite">
        {state.phase === "running" && PENDING.map(p => (
          <div key={p.name} className="cb-attack cb-attack--pending">
            <Spinner />
            <div><div className="cb-attack__name">{p.name}</div><div className="cb-attack__meta">{p.meta}</div></div>
            <span />
          </div>
        ))}
        {done && state.result.results.map(r => <AttackRow key={r.attack} r={r} />)}
        {state.phase === "error" && <ErrorCallout error={state.error}
          message={(state.error as { code?: string })?.code === "RATE_LIMITED" ? "The drill is cooling down, try again in a few seconds." : undefined} />}
      </div>

      {done && (
        <div className="cb-verdict" aria-live="polite">
          {verdict ? <Icon as={IconCircleCheck} /> : <Icon as={IconShieldX} style={{ color: "var(--attack)" }} />}
          <div>
            <p className="cb-heading">{verdict ? "Payout unchanged." : "Payout check failed."}</p>
            <p className="cb-muted" style={{ margin: 0 }}>
              {verdict ? "The stolen key couldn't redirect a single cheque." : "We couldn't confirm the payout is unchanged. Check the registry on the explorer."}
            </p>
          </div>
          {verdict && <ButtonLink href={nextHref} variant="primary" style={{ marginLeft: "auto" }}>Now change it the right way →</ButtonLink>}
        </div>
      )}
    </div>
  );
}
