"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useWriteContract } from "wagmi";
import { formatUnits, getAddress, type Address } from "viem";
import { aevum, TUSD8, tusd8Abi, TX_TYPE } from "@chequebook/shared";
import { AddressChip, Button, ErrorCallout, NoticeBanner, StatusChip, TxLink } from "@/components/index.ts";
import { Spinner } from "@/components/icons.tsx";
import { AGENT_RUN } from "@/lib/agent-run.ts";
import { agentWalletAbi } from "@/lib/agent-wallet.ts";
import { publicClient } from "@/lib/chain.ts";
import { shortDateTime } from "@/lib/format.ts";
import { useBooks } from "@/lib/queries.ts";
import { useWallet } from "@/lib/wallet.ts";

const WALLET = getAddress(AGENT_RUN.wallet);
const ZERO = "0x0000000000000000000000000000000000000000";
const DOCS = "https://github.com/Cage4D/cheque-book/blob/main/docs/INTEGRATION.md#8-agent-as-payer-an-ai-agent-pays-under-a-hard-cap";
/** "1.5 tUSD8"; at least one decimal. */
const usd = (v: bigint) => { const s = formatUnits(v, 6); return `${s.includes(".") ? s : `${s}.0`} tUSD8`; };

/** Straight from the chain: the wallet's owner, agent, limits, what's committed, and its tUSD8. */
function useAgentWallet() {
  return useQuery({
    queryKey: ["agent-wallet", WALLET],
    queryFn: async () => {
      const read = (functionName: "owner" | "agent" | "perChequeCap" | "totalCap" | "committed") => publicClient.readContract({ address: WALLET, abi: agentWalletAbi, functionName });
      const [owner, agent, per, total, committed, balance] = await Promise.all([
        read("owner"), read("agent"), read("perChequeCap"), read("totalCap"), read("committed"),
        publicClient.readContract({ address: TUSD8, abi: tusd8Abi, functionName: "balanceOf", args: [WALLET] }),
      ]);
      return { owner: owner as Address, agent: agent as Address, per: per as bigint, total: total as bigint, committed: committed as bigint, balance: balance as bigint };
    },
    refetchInterval: 15_000,
  });
}

export function AgentView() {
  const q = useAgentWallet();
  return (
    <div className="cb-page" style={{ maxWidth: 960 }}>
      <header className="flex flex-col gap-2">
        <span className="cb-coord">AGENT WALLET · AEVUM TESTNET</span>
        <h1 className="cb-display-l" style={{ margin: 0 }}>An AI agent&apos;s wallet, and its limits</h1>
        <p className="t-body" style={{ margin: 0, color: "var(--ink-2)", maxWidth: 640 }}>
          This wallet pays for plans on its own, through an agent key. The owner set how much it may spend; the chain enforces it,
          and only the owner can stop it. <a className="cb-link" href={DOCS} target="_blank" rel="noreferrer">How it works</a>
        </p>
      </header>
      {q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Reading the wallet from Aevum…</p>
        : q.error ? <ErrorCallout error={q.error} />
        : <Wallet w={q.data} />}
    </div>
  );
}

type W = NonNullable<ReturnType<typeof useAgentWallet>["data"]>;

function Wallet({ w }: { w: W }) {
  const revoked = w.agent === ZERO;
  const left = w.total > w.committed ? w.total - w.committed : 0n;
  const pct = w.total ? Math.min(100, Number((w.committed * 10_000n) / w.total) / 100) : 0;
  return (
    <>
      {revoked && (
        <NoticeBanner variant="warn" title="Agent revoked">
          The owner stopped this agent. Every cheque it wrote no longer verifies, so none of them can be cashed, and it can&apos;t write new ones.
        </NoticeBanner>
      )}
      <section className="cb-box flex flex-col gap-4" aria-label="Wallet" data-testid="agent-wallet">
        <span className="cb-box__coord cb-coord">WALLET</span>
        <ul className="cb-tile__list" style={{ fontSize: 14 }}>
          <li><span className="cb-muted">Wallet</span><AddressChip address={WALLET} label="agent wallet address" /></li>
          <li><span className="cb-muted">Owner</span><AddressChip address={w.owner} label="owner address" /></li>
          <li><span className="cb-muted">Agent</span>{revoked ? <span data-testid="agent-key">None (revoked)</span> : <AddressChip address={w.agent} label="agent key address" />}</li>
          <li><span className="cb-muted">Limit per cheque</span><span className="t-mono-data" data-testid="per-cheque">{usd(w.per)}</span></li>
          <li><span className="cb-muted">Limit in total</span><span className="t-mono-data" data-testid="total-limit">{usd(w.total)}</span></li>
          <li><span className="cb-muted">Balance</span><span className="t-mono-data" data-testid="balance">{usd(w.balance)}</span></li>
        </ul>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap justify-between gap-2" style={{ fontSize: 14 }}>
            <span>Committed <span className="t-mono-data" data-testid="committed">{usd(w.committed)}</span> of {usd(w.total)}</span>
            <span className="cb-muted" data-testid="left">{usd(left)} left</span>
          </div>
          <div className="cb-meter" role="meter" aria-label="Committed of the total limit" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
            aria-valuetext={`${usd(w.committed)} of ${usd(w.total)}`}>
            <div className="cb-meter__fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="cb-muted" style={{ margin: 0, fontSize: 13 }}>Everything the agent ever approved counts, cashed or not. A cancelled cheque gives its amount back.</p>
        </div>
      </section>
      <Books />
      <Revoke w={w} />
    </>
  );
}

function Books() {
  const q = useBooks(WALLET);
  return (
    <section className="flex flex-col gap-3" aria-label="Books the agent wrote">
      <h2 className="t-heading" style={{ margin: 0 }}>Books the agent wrote</h2>
      {q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        : q.error ? <ErrorCallout error={q.error} />
        : !q.data.books.length ? <p className="cb-muted" style={{ margin: 0 }}>None yet.</p>
        : (
          <ul className="cb-tile__list" style={{ fontSize: 14 }}>
            {[...q.data.books].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(b => (
              <li key={b.id} className="flex flex-wrap items-center gap-3">
                <Link className="cb-link" href={`/book/${b.id}`}>{b.merchant.name} · {b.plan.name}</Link>
                <span className="cb-muted">{shortDateTime(b.createdAt)}</span>
                <span className="flex flex-wrap gap-1">{b.cheques.map(c => <StatusChip key={c.i} status={c.status} />)}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/** Only the owner's wallet sees this: revoke() from that wallet, behind a confirm step. */
function Revoke({ w }: { w: W }) {
  const wallet = useWallet();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const [confirm, setConfirm] = useState(false);
  const [state, setState] = useState<"idle" | "wallet" | "mining" | "done">("idle");
  const [hash, setHash] = useState<`0x${string}` | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const isOwner = !!wallet.address && wallet.address.toLowerCase() === w.owner.toLowerCase();
  if (!isOwner || (w.agent === ZERO && state !== "done")) return null;

  const revoke = async () => {
    setErr(null); setState("wallet");
    try {
      const h = await writeContractAsync({ address: WALLET, abi: agentWalletAbi, functionName: "revoke", chainId: aevum.id, type: TX_TYPE, gas: 60_000n });
      setHash(h); setState("mining");
      const rc = await publicClient.waitForTransactionReceipt({ hash: h, timeout: 180_000 });
      if (rc.status !== "success") throw new Error("reverted");
      setState("done"); setConfirm(false);
      await qc.invalidateQueries({ queryKey: ["agent-wallet"] });
    } catch (e) { setErr(e); setState("idle"); }
  };

  return (
    <section className="cb-box flex flex-col gap-3" aria-label="Owner">
      <span className="cb-box__coord cb-coord">OWNER</span>
      {state === "done" ? (
        <p style={{ margin: 0 }} className="flex flex-wrap items-center gap-2">Agent revoked. {hash && <TxLink hash={hash} />}</p>
      ) : (
        <>
          <p style={{ margin: 0 }}>You own this wallet. Revoking stops the agent at once: every cheque it wrote stops verifying, and it can&apos;t write more. The tUSD8 stays in the wallet.</p>
          {!confirm ? <div><Button onClick={() => setConfirm(true)}>Revoke agent</Button></div> : (
            <div className="flex flex-col gap-2" role="group" aria-label="Confirm revoke">
              <p style={{ margin: 0 }}>Revoke the agent now? This can&apos;t be undone from here; a new agent key needs <span className="cb-mono">setAgent</span>.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={revoke} busy={state !== "idle"}>{state === "wallet" ? "Confirm in your wallet…" : state === "mining" ? "Revoking…" : "Yes, revoke"}</Button>
                <Button variant="ghost" onClick={() => setConfirm(false)} disabled={state !== "idle"}>Keep it running</Button>
              </div>
            </div>
          )}
        </>
      )}
      {!!err && <ErrorCallout error={err} />}
    </section>
  );
}
