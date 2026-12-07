import { SealBadge } from "./SealBadge.tsx";

type Props = {
  cashed: number;
  cancelled: number;
  /** Blocked redirect attempts, from the drill response. */
  blocked: number;
  written: number;
  /** tUSD8.balanceOf(REGISTRY) formatted; null when the read failed (shows "–", never a hopeful 0). */
  heldDisplay: string | null;
};

/** The closing card of /demo. Counts land with a 40ms stagger; no number counts up. */
/** The counts land as one wave: the first leads, the gaps shrink after it (never an even metronome). */
const LAND_DELAYS = [0, 50, 80];

export function ResultCard({ cashed, cancelled, blocked, written, heldDisplay }: Props) {
  const stats: [string, string][] = [
    [String(cashed), "cashed"],
    [String(cancelled), "cancelled"],
    [String(blocked), blocked === 1 ? "redirect attempt blocked" : "redirect attempts blocked"],
    ["0", "allowances"],
    [heldDisplay ?? "–", "tUSD8 held by the registry"],
    [String(written), "cheques written, 0 gas paid"],
  ];
  return (
    <section className="cb-result cb-gloss" aria-label="Demo result">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}><SealBadge>Payout route sealed with ML-DSA-65</SealBadge></div>
      <div className="cb-result__stats">
        {stats.map(([n, l], i) => (
          <div key={l} className="cb-result__stat cb-land" style={{ animationDelay: `${LAND_DELAYS[i] ?? 80}ms` }}>
            <div className="cb-result__n">{n}</div>
            <div className="cb-result__l">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
