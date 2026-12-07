import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { PlanView } from "./plan-view.tsx";

export const metadata: Metadata = { title: "Write your cheques" };

export default async function PlanPage({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  return (
    <SiteFrame>
      <PlanView planId={planId} />
    </SiteFrame>
  );
}
