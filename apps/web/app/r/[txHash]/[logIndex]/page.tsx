import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { ReceiptView } from "./receipt-view.tsx";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptPage({ params }: { params: Promise<{ txHash: string; logIndex: string }> }) {
  const { txHash, logIndex } = await params;
  return (
    <SiteFrame>
      <ReceiptView txHash={txHash} logIndex={logIndex} />
    </SiteFrame>
  );
}
