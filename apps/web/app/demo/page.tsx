import type { Metadata } from "next";
import type { PlanResponse } from "@chequebook/shared";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { serverGet } from "@/lib/server-api.ts";
import { DemoView } from "./demo-view.tsx";

export const metadata: Metadata = { title: "Demo" };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ plan?: string; book?: string }> }) {
  const sp = await searchParams;
  const planId = sp.plan && /^\d+$/.test(sp.plan) ? sp.plan : "1";
  // The plan in the first paint, as on /p/[planId]: the payer column has its height before hydration (no layout shift).
  const initialPlan = sp.book ? null : await serverGet<PlanResponse>(`/plans/${planId}`, 10);
  return (
    <SiteFrame hideLinks>
      <DemoView planId={planId} initialBook={sp.book ?? null} initialPlan={initialPlan ?? undefined} />
    </SiteFrame>
  );
}
