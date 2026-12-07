import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { MerchantSignIn } from "./sign-in.tsx";

export const metadata: Metadata = { title: "Merchant" };

export default function MerchantPage() {
  return (
    <SiteFrame>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "64px 16px" }}>
        <MerchantSignIn />
      </div>
    </SiteFrame>
  );
}
