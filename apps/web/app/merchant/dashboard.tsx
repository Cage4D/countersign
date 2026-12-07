"use client";
import { MerchantConsole, type Section } from "./console.tsx";
import { Overview } from "./sections/overview.tsx";
import { Payout } from "./sections/payout.tsx";
import { Plans } from "./sections/plans.tsx";
import { Settings } from "./sections/settings.tsx";
import { Webhooks } from "./sections/webhooks.tsx";

const SECTIONS = { overview: Overview, plans: Plans, payout: Payout, webhooks: Webhooks, settings: Settings } as const;

export function Dashboard({ section }: { section: Section }) {
  const S = SECTIONS[section];
  return <MerchantConsole section={section}>{me => <S me={me} />}</MerchantConsole>;
}
