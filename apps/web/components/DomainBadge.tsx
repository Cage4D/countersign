import { IconRosetteDiscountCheck } from "@tabler/icons-react";
import { Icon } from "./icons.tsx";

/** A verified merchant domain. Renders nothing unless `verified`: never fake trust. */
export function DomainBadge({ domain, verified }: { domain: string | null | undefined; verified: boolean }) {
  if (!verified || !domain) return null;
  return (
    <span className="cb-domain">
      <Icon as={IconRosetteDiscountCheck} />
      {domain}
      <span className="cb-sr"> (verified domain)</span>
    </span>
  );
}
