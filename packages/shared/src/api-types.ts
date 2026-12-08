/**
 * Response shapes of the public API (docs/API.md), mirrored from apps/api/src/services/views.ts and the controllers.
 * JSON only: bigints and on-chain values arrive as strings, addresses lowercase, times ISO-8601.
 */
import type { Hex } from "viem";

type Addr = `0x${string}`;

/** Cheque lifecycle (prisma `ChequeStatus`). */
export const CHEQUE_STATUSES = ["UPCOMING", "CASHING", "CASHED", "BOUNCED", "CANCEL_REQUESTED", "CANCELLED", "EXPIRED"] as const;
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];
/** Statuses that are still moving: the book page polls fast while any cheque is in one. */
export const LIVE_CHEQUE_STATUSES: readonly ChequeStatus[] = ["UPCOMING", "CASHING", "BOUNCED", "CANCEL_REQUESTED"];
/** Statuses the payer may still cancel. */
export const CANCELLABLE_STATUSES: readonly ChequeStatus[] = ["UPCOMING", "BOUNCED"];

export const API_ERROR_CODES = [
  "BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "RATE_LIMITED", "INTERNAL",
  "INVALID_SIGNATURE", "PLAN_INACTIVE", "PLAN_NOT_FOUND", "BAD_CHEQUE_SET", "BAD_START_TIME", "NONCE_USED", "BOOK_EXISTS",
  "MERCHANT_NOT_FOUND", "NOT_MERCHANT", "INVALID_PQ_SIGNATURE", "PQ_DEADLINE", "NO_PENDING_CHANGE",
  "CHAIN_REVERT", "RELAYER_UNAVAILABLE", "FAUCET_USED", "DEMO_DISABLED", "CANCEL_NOT_ALLOWED",
  "DNS_RECORD_NOT_FOUND", "NO_DOMAIN", "DRILL_UNAVAILABLE",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export type ApiErrorBody = { error: { code: ApiErrorCode | (string & {}); message: string } };

export type ApiConfig = {
  chainId: number;
  rpc: string;
  explorer: string;
  addresses: { tusd8: Addr; verifier: Addr; adapter: Addr; registry: Addr };
  /** Seconds between a scheduled payout change and its activation (120 in the demo). */
  routeDelay: number;
  deployBlock: string;
  verifierLocked: boolean;
  tusd8Domain: { name: string; version: string; chainId: number; verifyingContract: Addr };
  demoMode: boolean;
};

export type PendingChange = { newPayout: Addr; activeAt: string | null };

export type MerchantPublic = {
  id: number;
  name: string;
  domain: string | null;
  domainVerified: boolean;
  payout: Addr;
  payoutUrl: string;
  pqSealed: true;
  pqKeyHash: Hex;
  sealTx: Hex | null;
  sealTxUrl: string | null;
  pendingChange: PendingChange | null;
};

export type PlanView = {
  id: number;
  merchantId: number;
  name: string;
  /** Base units (6 dp). */
  amount: string;
  amountDisplay: string;
  interval: number;
  count: number;
  cashWindow: number;
  active: boolean;
  createTx: Hex | null;
};

/** GET /plans/:planId */
export type PlanResponse = PlanView & { merchant: MerchantPublic; startTimeSuggestion: number };

export type ChequeView = {
  i: number;
  nonce: Hex;
  status: ChequeStatus;
  amount: string;
  amountDisplay: string;
  validAfter: string;
  validBefore: string;
  dueAt: string;
  expiresAt: string;
  attempts: number;
  nextAttemptAt: string | null;
  cashTx: Hex | null;
  cashTxUrl: string | null;
  cancelTx: Hex | null;
  cancelTxUrl: string | null;
  lastBounceTx: Hex | null;
  lastBounceTxUrl: string | null;
  /**
   * The registry error from the relayer's last check of `tryCash`, while the cheque can't be cashed for a reason other
   * than funds or timing: `BadChequeSignature` (the payer's ERC-1271 wallet stopped accepting it, e.g. a revoked
   * AgentWallet), `PlanInactive`, `ChequeUsed`, … Null once a cash is sent, or if no check has failed.
   */
  lastRevert: string | null;
};

/** GET /chequebooks/:id */
export type ChequebookView = {
  id: string;
  planId: number;
  payer: Addr;
  startTime: string;
  createdAt: string;
  plan: PlanView;
  merchant: MerchantPublic;
  cheques: ChequeView[];
};
/** POST /chequebooks → 201 */
export type ChequebookCreated = ChequebookView & { warnings: "LOW_BALANCE"[] };
/** GET /chequebooks?payer= */
export type ChequebookList = { books: ChequebookView[] };

/** GET /receipts/:txHash/:logIndex */
export type ReceiptResponse = {
  id: string;
  event: string;
  args: Record<string, unknown>;
  amountDisplay?: string;
  txHash: Hex;
  blockNumber: string;
  timestamp: string;
  confirmations: string;
  explorerUrl: string;
  plan: PlanView | null;
  merchant: MerchantPublic | null;
};

/** POST /demo/drill */
export type DrillAttackResult = {
  attack: "forged-pq-signature" | "replayed-pq-signature" | (string & {});
  sender?: Addr;
  txHash?: Hex;
  explorerUrl?: string;
  status: "reverted" | "success" | "pending" | "skipped";
  revertError?: string;
  gasUsed?: string | null;
  replayOf?: Hex;
  replayOfUrl?: string;
  signedDeadline?: string;
  reason?: string;
};
export type DrillResponse = { merchantId: number; attacker: Addr; results: DrillAttackResult[]; payoutUnchanged: boolean };

/** GET /demo-merchant/status */
export type RouteNotice =
  | { kind: "scheduled"; newPayout: Addr; activeAt: string; txHash: Hex }
  | { kind: "changed"; newPayout: Addr; txHash: Hex }
  | { kind: "cancelled"; txHash: Hex };
export type DemoMerchantEvent = { id: string; type: string; verified: boolean; receivedAt: string; data: Record<string, any> | undefined };
export type DemoMerchantStatus = {
  merchantId: number;
  configured: boolean;
  activeUntil: string | null;
  routeNotice: RouteNotice | null;
  lastEvents: DemoMerchantEvent[];
};
