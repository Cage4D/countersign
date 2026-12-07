import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { Dashboard } from "./dashboard.tsx";

export const metadata: Metadata = { title: "Merchant · Overview" };

export default function Page() {
  return <SiteFrame><Dashboard section="overview" /></SiteFrame>;
}
