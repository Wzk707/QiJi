import type { Metadata } from "next";
import { CampusAgent } from "@/components/campus-agent";

export const metadata: Metadata = { title: "小智寻物助手 · 智寻校园" };

export default function AgentPage() {
  return <CampusAgent />;
}
