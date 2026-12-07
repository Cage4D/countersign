import Link from "next/link";
import { ButtonLink } from "@/components/Button.tsx";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { LiveConfig } from "./live-config.tsx";

export default function Home() {
  return (
    <SiteFrame>
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "64px 16px", display: "flex", flexDirection: "column", gap: 32 }}>
        <section style={{ background: "var(--canvas)", padding: "24px 0", display: "flex", flexDirection: "column", gap: 20 }}>
          <h1 className="t-display-xl" style={{ margin: 0, maxWidth: 720 }}>Pay on a schedule with a book of signed cheques.</h1>
          <p className="t-body" style={{ margin: 0, color: "var(--ink-2)", maxWidth: 620 }}>
            Write every cheque up front. There&apos;s no allowance and no deposit, and you can cancel any future cheque for free.
            The merchant&apos;s payout route is protected by a post-quantum signature, so even a stolen wallet key can&apos;t redirect a single cheque.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <ButtonLink href="/p/1" variant="primary">Try the demo</ButtonLink>
            <ButtonLink href="/drill">Run the Q-Day drill</ButtonLink>
            <Link className="cb-link" href="/demo-merchant" style={{ fontSize: 14, marginLeft: 8 }}>See Northwind Hosting</Link>
          </div>
        </section>
        <LiveConfig />
      </div>
    </SiteFrame>
  );
}
