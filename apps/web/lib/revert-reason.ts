/**
 * Plain words for the registry error that stopped the relayer cashing a cheque (ChequeView.lastRevert). These are
 * reverts, not bounces: the money never moved, and retrying won't help unless the payer or merchant changes something.
 */
export function revertReason(name: string): string {
  switch (name) {
    case "BadChequeSignature": return "The payer's wallet no longer accepts this cheque's signature (agent revoked)";
    case "PlanInactive": return "The merchant has paused this plan";
    case "ChequeUsed": return "Its authorization was already used or cancelled on tUSD8";
    default: return `The registry refused it (${name})`;
  }
}
