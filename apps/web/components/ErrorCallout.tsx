import type { ReactNode } from "react";
import { IconAlertCircle, IconPlayerPause } from "@tabler/icons-react";
import { cx } from "@/lib/cx.ts";
import { describeError, type Tone } from "@/lib/errors.ts";
import { Icon } from "./icons.tsx";

type Props = {
  /** Anything thrown (ApiError, viem/wallet error): mapped to spec §10 copy. */
  error?: unknown;
  /** Or a message written in place. */
  message?: ReactNode;
  tone?: Tone;
  /** The next step as a small button (Switch network, Resume, Open your book). */
  action?: ReactNode;
  /** Context for messages that name something ("it's cashed"). */
  status?: string;
};

/** Says what went wrong and what to do. Wallet rejection is a neutral "Cancelled", never an error. */
export function ErrorCallout({ error, message, tone, action, status }: Props) {
  const d = error !== undefined ? describeError(error, { status }) : null;
  const t = tone ?? d?.tone ?? "error";
  return (
    <div className={cx("cb-err", t === "neutral" && "cb-err--neutral")} role={t === "error" ? "alert" : "status"}>
      <Icon as={t === "error" ? IconAlertCircle : IconPlayerPause} />
      <div>
        <div className="cb-err__msg">{message ?? d?.message}</div>
        {action && <div className="cb-err__act">{action}</div>}
      </div>
    </div>
  );
}
