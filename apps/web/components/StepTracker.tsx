import { IconCircle, IconCircleCheck, IconCircleDot } from "@tabler/icons-react";
import { Icon, Spinner } from "./icons.tsx";

export type Step = { label: string; optional?: boolean };

/** The /demo judge path (spec §8.2). */
export const JUDGE_PATH: Step[] = [
  { label: "Open plan" },
  { label: "Write 3 cheques" },
  { label: "Cheque 1 cashes" },
  { label: "Q-Day drill" },
  { label: "Legit PQ payout change" },
  { label: "Cancel #3", optional: true },
];

const stateOf = (i: number, current: number) =>
  i < current ? "done" : i === current ? "current" : i === current + 1 ? "next" : "later";

/** Merchant onboarding (spec §6.3), one active step at a time. */
export const ONBOARDING: Step[] = [{ label: "Business" }, { label: "Key card" }, { label: "Register" }];

/**
 * Vertical glossy pills in depth: the current step steps forward, the next ones recede and blur.
 * `current` = steps.length means every step is done.
 * `row`: a flat horizontal strip (forms). There the current step waits for the user, so it shows a dot, and a
 * spinner only while `working`.
 */
export function StepTracker({ steps = JUDGE_PATH, current, label = "Demo progress", row, working }: { steps?: Step[]; current: number; label?: string; row?: boolean; working?: boolean }) {
  return (
    <ol className={row ? "cb-steps cb-steps--row" : "cb-steps"} aria-label={label}>
      {steps.map((s, i) => {
        const st = stateOf(i, current);
        const glossy = st === "done" || st === "current";
        return (
          <li key={s.label} className={glossy ? "cb-step cb-gloss" : "cb-step"} data-state={st} aria-current={st === "current" ? "step" : undefined}>
            {st === "done" ? <Icon as={IconCircleCheck} /> : st === "current" ? (row && !working ? <Icon as={IconCircleDot} /> : <Spinner />) : <Icon as={IconCircle} />}
            {s.label}
            {s.optional && <span className="cb-step__opt">optional</span>}
            {st === "done" && <span className="cb-sr"> (done)</span>}
            {st === "current" && row && <span className="cb-sr"> (current step)</span>}
          </li>
        );
      })}
    </ol>
  );
}
