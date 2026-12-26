import { ServiceAssistant } from "@/components/service-assistant";
export const metadata = { title: "小智 · 骑迹" };
export default async function AgentPage({searchParams}:{searchParams:Promise<{service?:string}>}) {
  return <ServiceAssistant start={(await searchParams).service} />;
}
