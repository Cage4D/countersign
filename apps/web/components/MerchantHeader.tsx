import type { MerchantPublic } from "@chequebook/shared";
import { DomainBadge } from "./DomainBadge.tsx";
import { SealBadge } from "./SealBadge.tsx";

/** Merchant name with its trust badges: verified domain (only if verified) and the PQ seal. */
export function MerchantHeader({ merchant, routeDelaySec, kicker }: { merchant: MerchantPublic; routeDelaySec?: number; kicker?: string }) {
  return (
    <header className="flex flex-col gap-3">
      {kicker && <span className="cb-coord">{kicker}</span>}
      <h1 className="cb-display-l" style={{ overflowWrap: "anywhere" }}>{merchant.name}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <DomainBadge domain={merchant.domain} verified={merchant.domainVerified} />
        <SealBadge pqKeyHash={merchant.pqKeyHash} sealTxUrl={merchant.sealTxUrl}
          merchantName={merchant.name.split(" ")[0]} routeDelaySec={routeDelaySec} />
      </div>
    </header>
  );
}
