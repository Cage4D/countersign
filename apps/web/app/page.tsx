import Link from "next/link";
import { ButtonLink } from "@/components/Button.tsx";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { HeroScene, HowItWorks, RecentActivity } from "./home-sections.tsx";
import { LiveConfig } from "./live-config.tsx";
import { AgentSection } from "./agent-section.tsx";

export default function Home() {
  return (
    <SiteFrame>
      <div className="cb-page cb-page--wide" style={{ gap: "var(--space-16)" }}>
        <section className="cb-split cb-split--even" style={{ alignItems: "center" }} aria-label="Countersign">
          <div className="flex flex-col gap-6">
            <span className="cb-coord">COUNTERSIGN · AEVUM TESTNET</span>
            <h1 className="t-display-xl" style={{ margin: 0 }}>Pay on a schedule with a book of signed cheques.</h1>
            <p className="t-body" style={{ margin: 0, color: "var(--ink-2)", maxWidth: 560 }}>
              Write every cheque up front. There&apos;s no allowance and no deposit, and you can cancel any future cheque for free.
              The merchant&apos;s payout route is protected by a post-quantum signature, so even a stolen wallet key can&apos;t redirect a single cheque.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <ButtonLink href="/p/1" variant="primary">Try the demo</ButtonLink>
              <ButtonLink href="/drill">Run the Q-Day drill</ButtonLink>
              <Link className="cb-link" href="/demo-merchant" style={{ fontSize: 14, marginLeft: 8 }}>See Northwind Hosting</Link>
            </div>
          </div>
          <HeroScene />
        </section>
        <HowItWorks />
        <AgentSection />
        <div className="cb-split" style={{ alignItems: "start" }}>
          <RecentActivity />
          <LiveConfig />
        </div>
      </div>
    </SiteFrame>
  );
}
