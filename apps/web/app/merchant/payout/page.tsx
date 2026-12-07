import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { Dashboard } from "../dashboard.tsx";

export const metadata: Metadata = { title: "Merchant · Payout" };

export default function Page() {
  return <SiteFrame><Dashboard section="payout" /></SiteFrame>;
}
