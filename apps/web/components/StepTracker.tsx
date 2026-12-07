import { IconCircle, IconCircleCheck } from "@tabler/icons-react";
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

/**
 * Vertical glossy pills in depth: the current step steps forward, the next ones recede and blur.
 * `current` = steps.length means every step is done.
 */
export function StepTracker({ steps = JUDGE_PATH, current }: { steps?: Step[]; current: number }) {
  return (
    <ol className="cb-steps" aria-label="Demo progress">
      {steps.map((s, i) => {
        const st = stateOf(i, current);
        const glossy = st === "done" || st === "current";
        return (
          <li key={s.label} className={glossy ? "cb-step cb-gloss" : "cb-step"} data-state={st} aria-current={st === "current" ? "step" : undefined}>
            {st === "done" ? <Icon as={IconCircleCheck} /> : st === "current" ? <Spinner /> : <Icon as={IconCircle} />}
            {s.label}
            {s.optional && <span className="cb-step__opt">optional</span>}
            {st === "done" && <span className="cb-sr"> (done)</span>}
          </li>
        );
      })}
    </ol>
  );
}
