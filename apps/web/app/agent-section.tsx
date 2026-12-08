import Link from "next/link";
import { TxLink } from "@/components/TxLink.tsx";
import { AGENT_RUN } from "@/lib/agent-run.ts";
import { explorerAddress, shortAddr } from "@/lib/format.ts";

const DOCS = "https://github.com/Cage4D/countersign/blob/main/docs/INTEGRATION.md#8-agent-as-payer-an-ai-agent-pays-under-a-hard-cap";

const POINTS: [string, string][] = [
  ["Limits enforced on-chain", "You set what the agent may spend per cheque and in total. The wallet checks every cheque against both on-chain, and a cheque it hasn't approved can't be cashed, so a runaway agent can't spend past them."],
  ["The same book a person writes", "The agent uses the public API and the same cheque format. Merchants see an ordinary book and get paid the same way."],
  ["One call stops it", "Revoke the agent and every cheque it wrote stops verifying, so none of them can be cashed. You can also cancel single cheques."],
];

/** Agents as payers (docs/INTEGRATION.md §8): what they get, and the real run on Aevum. Server-rendered, no requests. */
export function AgentSection() {
  return (
    <section className="cb-split cb-split--even" style={{ alignItems: "start" }} aria-labelledby="agent-title">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <span className="cb-coord">AGENTS · LIVE ON AEVUM</span>
          <h2 id="agent-title" className="cb-display-l" style={{ margin: 0 }}>Let an AI agent pay, within limits you set.</h2>
        </header>
        <p className="t-body" style={{ margin: 0, color: "var(--ink-2)", maxWidth: 560 }}>
          Give an agent its own key and a smart wallet with a cap. It can subscribe to plans and pay on schedule without
          ever holding your wallet key.
        </p>
        <ul className="flex flex-col gap-4" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {POINTS.map(([title, body]) => (
            <li key={title} className="flex flex-col gap-1">
              <h3 className="t-heading" style={{ margin: 0 }}>{title}</h3>
              <p className="cb-muted" style={{ margin: 0, fontSize: 14 }}>{body}</p>
            </li>
          ))}
        </ul>
        <a className="cb-link" href={DOCS} target="_blank" rel="noreferrer" style={{ alignSelf: "flex-start", fontSize: 14 }}>
          How it works, Integration guide
        </a>
      </div>
      <div className="cb-box flex flex-col gap-3" data-testid="agent-run">
        <span className="cb-box__coord cb-coord">RUN · DEC 8</span>
        <h3 className="t-heading" style={{ margin: 0 }}>An agent paid a real plan</h3>
        <p className="cb-muted" style={{ margin: 0, fontSize: 14 }}>
          A script with its own key wrote a {AGENT_RUN.cheques}-cheque book for {AGENT_RUN.plan} from a capped wallet. The
          cashier cashed all {AGENT_RUN.cheques}.
        </p>
        <ul className="cb-tile__list" style={{ fontSize: 14 }}>
          <li>
            <span className="cb-muted">Wallet</span>
            <a className="cb-tx" href={explorerAddress(AGENT_RUN.wallet)} target="_blank" rel="noreferrer" title={AGENT_RUN.wallet}>{shortAddr(AGENT_RUN.wallet)}</a>
          </li>
          <li><span className="cb-muted">Limit per cheque</span><span className="t-mono-data">{AGENT_RUN.perCheque} tUSD8</span></li>
          <li><span className="cb-muted">Limit in total</span><span className="t-mono-data">{AGENT_RUN.total} tUSD8</span></li>
          <li><span className="cb-muted">Approval</span><TxLink hash={AGENT_RUN.approveTx} /></li>
          <li><span className="cb-muted">Cheques</span><span className="t-mono-data">{AGENT_RUN.cheques} of {AGENT_RUN.cheques} cashed</span></li>
        </ul>
        <div className="flex flex-wrap gap-4" style={{ fontSize: 14 }}>
          <Link className="cb-link" href="/agent">See the agent&apos;s wallet and limits</Link>
          <Link className="cb-link" href={`/book/${AGENT_RUN.book}`}>Open the agent&apos;s book</Link>
        </div>
      </div>
    </section>
  );
}
