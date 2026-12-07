"use client";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zWebhookPut } from "@chequebook/shared";
import { Button, ErrorCallout, NoticeBanner } from "@/components/index.ts";
import { CopyField } from "@/components/CopyField.tsx";
import { Icon, Spinner } from "@/components/icons.tsx";
import { IconCircleCheck, IconCircleX } from "@tabler/icons-react";
import { api } from "@/lib/api.ts";
import { shortDateTime, timeHMS } from "@/lib/format.ts";
import { mk, useDeliveries, type Me } from "@/lib/merchant.tsx";

const DOCS = "https://github.com/Cage4D/cheque-book/blob/main/docs/WEBHOOKS.md";

export function Webhooks({ me }: { me: Me }) {
  return (
    <div className="flex flex-col gap-8">
      <Endpoint me={me} />
      <Log />
    </div>
  );
}

function Endpoint({ me }: { me: Me }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState(me.webhook.url ?? "");
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [test, setTest] = useState<{ ok: boolean; status: number | null; error: string | null } | null>(null);
  const [testing, setTesting] = useState(false);
  const id = useId();
  const https = /^https:\/\/[^\s]+$/i.test(url.trim());
  const changed = url.trim() !== (me.webhook.url ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true); setTest(null);
    try {
      const r = await api<{ url: string; secret: string }>("/merchants/me/webhook", { method: "PUT", body: zWebhookPut.parse({ url: url.trim() }) });
      setSecret(r.secret);
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const sendTest = async () => {
    setErr(null); setTesting(true); setTest(null);
    try { setTest(await api("/merchants/me/webhook/test", { body: {} })); await qc.invalidateQueries({ queryKey: mk.deliveries }); }
    catch (x) { setErr(x); } finally { setTesting(false); }
  };

  return (
    <section className="cb-box flex flex-col gap-4">
      <span className="cb-box__coord cb-coord">WEBHOOK</span>
      <form className="flex flex-col gap-3" onSubmit={save}>
        <div className="cb-field">
          <label htmlFor={id}>Endpoint URL</label>
          <input id={id} className="cb-input cb-mono" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/chequebook" spellCheck={false}
            aria-invalid={(url && !https) || undefined} />
          {url && !https ? <span className="cb-field__hint cb-field__hint--err">Use an https:// URL.</span>
            : <span className="cb-field__hint">We POST signed events here: cheques cashed, bounced and cancelled, payout and key changes. <a className="cb-link" href={DOCS} target="_blank" rel="noreferrer">How to verify them</a>.</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy} disabled={!https || (!changed && me.webhook.configured)}>{me.webhook.configured && !changed ? "Saved" : "Save endpoint"}</Button>
          {me.webhook.configured && <Button variant="ghost" busy={busy} disabled={!https} onClick={save as never}>Regenerate secret</Button>}
          {me.webhook.configured && <Button variant="ghost" onClick={sendTest} busy={testing}>Send test</Button>}
        </div>
      </form>
      {secret && (
        <NoticeBanner variant="warn" title="Store this now; it won't be shown again">
          <CopyField label="Signing secret" value={secret} />
          <span className="cb-muted" style={{ fontSize: 13 }}>Saving the endpoint again rotates the secret.</span>
        </NoticeBanner>
      )}
      {test && (
        <p className="flex items-center gap-2" style={{ margin: 0 }} role="status">
          <Icon as={test.ok ? IconCircleCheck : IconCircleX} style={{ color: test.ok ? "var(--status-cashed)" : "var(--danger)" }} />
          {test.ok ? `Your endpoint answered ${test.status}.` : `Failed${test.status ? ` with HTTP ${test.status}` : ""}${test.error ? `: ${test.error}` : ""}.`}
        </p>
      )}
      {!!err && <ErrorCallout error={err} />}
    </section>
  );
}

function Log() {
  const q = useDeliveries();
  const th: React.CSSProperties = { padding: "8px 12px 8px 0", fontWeight: 500, borderBottom: "1px solid var(--line)", textAlign: "left" };
  const td: React.CSSProperties = { padding: "8px 12px 8px 0", borderBottom: "1px solid var(--line)" };
  return (
    <section className="bg-canvas flex flex-col gap-3" aria-label="Delivery log">
      <h2 className="t-heading" style={{ margin: 0 }}>Delivery log</h2>
      {q.isPending ? <p className="cb-muted flex items-center gap-2"><Spinner />Loading…</p>
        : q.error ? <ErrorCallout error={q.error} />
        : !q.data.deliveries.length ? <p className="cb-muted">Nothing delivered yet.</p>
        : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full" style={{ borderCollapse: "collapse", fontSize: 14 }}>
              <thead className="cb-muted"><tr><th style={th} scope="col">Event</th><th style={th} scope="col">Attempt</th><th style={th} scope="col">HTTP</th><th style={th} scope="col">Result</th><th style={th} scope="col">Next retry</th><th style={th} scope="col">Time</th></tr></thead>
              <tbody>
                {q.data.deliveries.map(d => (
                  <tr key={d.id}>
                    <td style={td} className="cb-mono">{d.type}</td>
                    <td style={td}>{d.attempt}</td>
                    <td style={td}>{d.status ?? "–"}</td>
                    <td style={td}>
                      <span className="inline-flex items-center gap-1">
                        <Icon as={d.ok ? IconCircleCheck : IconCircleX} style={{ color: d.ok ? "var(--status-cashed)" : "var(--danger)" }} />
                        {d.ok ? "Delivered" : d.error ?? "Failed"}
                      </span>
                    </td>
                    <td style={td}>{!d.ok && d.nextAttemptAt ? timeHMS(d.nextAttemptAt) : "–"}</td>
                    <td style={td}>{shortDateTime(d.deliveredAt ?? d.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
