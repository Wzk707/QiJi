import type { Metadata } from "next";
import { CampusAgent } from "@/components/campus-agent";
import { POST_TYPES } from "@/types/api";

export const metadata: Metadata = { title: "小智寻物助手 · 智寻校园" };

type AgentSearchParams = {
  q?: string;
  intent?: string;
  task?: string;
};

export default async function AgentPage({ searchParams }: { searchParams: Promise<AgentSearchParams> }) {
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q.trim().slice(0, 500) : undefined;
  const initialIntent = POST_TYPES.find((value) => value === params.intent);
  const initialTask = typeof params.task === "string" && /^[0-9a-f]{32}$/.test(params.task) ? params.task : undefined;
  return <CampusAgent initialQuery={initialQuery} initialIntent={initialIntent} initialTask={initialTask} />;
}
