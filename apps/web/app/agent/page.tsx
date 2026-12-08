import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame.tsx";
import { AgentView } from "./agent-view.tsx";

export const metadata: Metadata = { title: "Agent wallet" };

export default function AgentPage() {
  return <SiteFrame><AgentView /></SiteFrame>;
}
