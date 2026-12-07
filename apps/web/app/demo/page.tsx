import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { DemoView } from "./demo-view.tsx";

export const metadata: Metadata = { title: "Demo" };

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ plan?: string; book?: string }> }) {
  const sp = await searchParams;
  return (
    <SiteFrame hideLinks>
      <DemoView planId={sp.plan && /^\d+$/.test(sp.plan) ? sp.plan : "1"} initialBook={sp.book ?? null} />
    </SiteFrame>
  );
}
