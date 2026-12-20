import { PublishItem } from "@/components/publish-item";

export const metadata = { title: "发布物品 · 智寻校园" };

export default async function PublishPage({ searchParams }: { searchParams: Promise<{ task?: string; description?: string }> }) {
  const params = await searchParams;
  const isTask = params.task === "lost";
  const description = isTask && typeof params.description === "string" ? params.description.slice(0, 1000) : "";
  return <PublishItem key={JSON.stringify([isTask, description])} task={isTask} initialDescription={description} />;
}
