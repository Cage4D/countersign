import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import type { PlanResponse } from "@chequebook/shared";
import { serverGet } from "@/lib/server-api.ts";
import { PlanView } from "./plan-view.tsx";

export const metadata: Metadata = { title: "Write your cheques" };

export default async function PlanPage({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  // First paint with the plan already in the HTML (a copy up to 10 s old); the client refetches on mount and polls.
  const initial = /^\d+$/.test(planId) ? await serverGet<PlanResponse>(`/plans/${planId}`, 10) : null;
  return (
    <SiteFrame>
      <PlanView planId={planId} initial={initial ?? undefined} />
    </SiteFrame>
  );
}
