import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { DrillView } from "./drill-view.tsx";

export const metadata: Metadata = { title: "Q-Day drill" };

export default function DrillPage() {
  return <SiteFrame><DrillView /></SiteFrame>;
}
