import { BaseError, ChainMismatchError, InsufficientFundsError, SwitchChainError, UserRejectedRequestError } from "viem";
import { ApiError } from "./api.ts";

export type Tone = "error" | "neutral";
export type ErrorAction = "switch-network" | "open-book" | "sign-in" | "onboarding" | "refresh" | "retry" | "prepare-again";
export type Described = { message: string; tone: Tone; code?: string; action?: ErrorAction };

const BUSY = "The service is busy. Try again shortly.";

/** API error codes → user copy (spec §10). `ctx` fills the few messages that name something. */
export function errorCopy(code: string, ctx: { status?: string; message?: string } = {}): Described {
  const e = (message: string, action?: ErrorAction, tone: Tone = "error"): Described => ({ message, tone, code, action });
  switch (code) {
    case "INVALID_SIGNATURE": return e("That signature doesn't match your wallet or this network. Check you're on Aevum (44005) with the right account.", "switch-network");
    case "BAD_CHEQUE_SET": return e("Something's off with the schedule. Reload the plan and try again.", "refresh");
    case "BAD_START_TIME": return e("The start time passed before your book was sent. Write the cheques again: they now start from now.", undefined, "neutral");
    case "NONCE_USED":
    case "BOOK_EXISTS": return e("You've already written this cheque book.", "open-book", "neutral");
    case "PLAN_INACTIVE":
    case "PLAN_NOT_FOUND": return e("This plan isn't available.");
    case "CANCEL_NOT_ALLOWED": return e(`This cheque already moved on${ctx.status ? ` (it's ${ctx.status.toLowerCase().replace(/_/g, " ")})` : ""}. Refreshing.`, "refresh", "neutral");
    case "UNAUTHORIZED": return e("Please sign in again.", "sign-in", "neutral");
    case "NOT_MERCHANT": return e("This wallet hasn't registered a merchant yet.", "onboarding", "neutral");
    case "INVALID_PQ_SIGNATURE": return e("Your key card's signature wasn't accepted. Check it's the card with your merchant's fingerprint, then try again.", "retry");
    case "PQ_DEADLINE": return e("That request expired. Preparing a fresh one…", "prepare-again", "neutral");
    case "NO_PENDING_CHANGE": return e("There's no pending payout change.", undefined, "neutral");
    case "CONFLICT": return e("Another change is still being confirmed. Try again in a moment.", "retry", "neutral");
    case "CHAIN_REVERT": return e(`The chain would reject this: ${ctx.message ?? "reverted"}.`);
    case "DNS_RECORD_NOT_FOUND": return e("We couldn't find the record yet. DNS can take a few minutes.", "retry", "neutral");
    case "NO_DOMAIN": return e("Add a domain first, then verify it.", undefined, "neutral");
    case "FAUCET_USED": return e("This address already received test funds.", undefined, "neutral");
    case "RATE_LIMITED": return e("Too many requests. Wait a few seconds.", "retry", "neutral");
    case "NOT_FOUND": return e("We couldn't find that. Check the link.");
    case "MERCHANT_NOT_FOUND": return e("This merchant isn't registered.");
    case "BAD_REQUEST": return e("That request wasn't valid. Check the link or the details you entered.");
    case "DEMO_DISABLED": return e("Demo features are turned off on this deployment.", undefined, "neutral");
    case "FORBIDDEN": return e("This wallet isn't allowed to do that.", undefined, "neutral");
    case "NETWORK": return e("We couldn't reach Countersign. Check your connection and try again.", "retry");
    case "RELAYER_UNAVAILABLE":
    case "DRILL_UNAVAILABLE":
    case "INTERNAL":
    default:
      return e(BUSY, "retry");
  }
}

/** Anything thrown by the API client, viem or the wallet → one line of user copy. Never raw exception text. */
export function describeError(err: unknown, ctx?: { status?: string }): Described {
  if (err instanceof ApiError) {
    const d = errorCopy(err.code, { ...ctx, message: err.message });
    if (d.message === BUSY) console.warn(`[chequebook] API ${err.code} (${err.status})`);
    return d;
  }
  const w = walletError(err);
  if (w) return w;
  console.warn("[chequebook] unexpected error", err instanceof BaseError ? err.shortMessage : err);
  return { message: "Something went wrong. Try again.", tone: "error", action: "retry" };
}

/** Wallet / EIP-1193 / JSON-RPC errors (spec §10, "Wallet errors"). Null if it isn't one we know. */
export function walletError(err: unknown): Described | null {
  const w = (message: string, code: string, tone: Tone = "error", action?: ErrorAction): Described => ({ message, tone, code, action });
  if (isUserRejection(err)) return w("Cancelled.", "USER_REJECTED", "neutral");
  if (isUnauthorized(err)) return w("Your wallet hasn't given this site access to that account. Reconnect it in your wallet, then try again.", "WALLET_UNAUTHORIZED", "error", "retry");
  if (hasCode(err, -32002)) return w("Your wallet already has a request waiting. Open your wallet to finish or close it, then try again.", "WALLET_REQUEST_PENDING", "neutral", "retry");
  if (hasCode(err, 4902) || /unrecognized chain|chain .* not (been )?added/i.test(messages(err))) {
    return w("Your wallet doesn't know Aevum yet. Add Aevum (44005) in your wallet, or approve adding it when asked.", "CHAIN_UNKNOWN", "error", "switch-network");
  }
  if (isWrongChain(err)) return w("Your wallet is on another network. Switch to Aevum (44005).", "WRONG_CHAIN", "error", "switch-network");
  if (hasCode(err, 4901)) return w("Your wallet isn't connected to Aevum right now. Switch to Aevum (44005), then try again.", "CHAIN_DISCONNECTED", "error", "switch-network");
  if (hasCode(err, 4900)) return w("Your wallet is disconnected. Unlock it or reconnect, then try again.", "WALLET_DISCONNECTED", "error", "retry");
  if (hasCode(err, 4200)) return w("Your wallet can't do this. Try MetaMask or Rabby.", "WALLET_UNSUPPORTED");
  if (isInsufficientFunds(err)) return w("Your wallet doesn't have enough tQDAY to pay the gas for this.", "INSUFFICIENT_GAS");
  return null;
}

/** Every error in the cause chain (viem's walk() only works on viem errors; wagmi's and plain objects nest `cause` too). */
function chain(err: unknown): { code?: unknown; name?: unknown; message?: unknown; shortMessage?: unknown; details?: unknown }[] {
  const out: object[] = [];
  let e: unknown = err;
  for (let i = 0; i < 12 && e && typeof e === "object" && !out.includes(e); i++) { out.push(e); e = (e as { cause?: unknown }).cause; }
  return out as ReturnType<typeof chain>;
}
const hasCode = (err: unknown, code: number) => chain(err).some(e => e.code === code);
const messages = (err: unknown) => chain(err).map(e => [e.shortMessage, e.message, e.details].filter(x => typeof x === "string").join(" ")).join(" ");

export function isUserRejection(err: unknown): boolean {
  return chain(err).some(e => e instanceof UserRejectedRequestError || e.code === 4001 || e.code === "ACTION_REJECTED" || e.name === "UserRejectedRequestError");
}

/** EIP-1193 4100: the wallet no longer lets this site use the account (or the method). */
export function isUnauthorized(err: unknown): boolean {
  return hasCode(err, 4100);
}

export function isWrongChain(err: unknown): boolean {
  return chain(err).some(e => e instanceof ChainMismatchError || e instanceof SwitchChainError || e.name === "ChainMismatchError" || e.name === "ConnectorChainMismatchError");
}

export function isInsufficientFunds(err: unknown): boolean {
  return chain(err).some(e => e instanceof InsufficientFundsError || e.name === "InsufficientFundsError") || /insufficient funds/i.test(messages(err));
}
