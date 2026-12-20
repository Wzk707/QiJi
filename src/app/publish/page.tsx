import { PublishItem } from "@/components/publish-item";
import { ITEM_CATEGORIES, POST_TYPES, campusPlace } from "@/types/api";

export const metadata = { title: "发布物品 · 智寻校园" };

type PublishSearchParams = {
  task?: string;
  type?: string;
  description?: string;
  place?: string;
  category?: string;
};

export default async function PublishPage({ searchParams }: { searchParams: Promise<PublishSearchParams> }) {
  const params = await searchParams;
  const isTask = params.task === "lost";
  const initialType = isTask ? "lost" : POST_TYPES.find((value) => value === params.type);
  const description = isTask && typeof params.description === "string" ? params.description.slice(0, 1000) : "";
  const place = campusPlace(params.place);
  const initialCategory = ITEM_CATEGORIES.find((value) => value === params.category);

  return (
    <PublishItem
      key={JSON.stringify([isTask, initialType, description, place?.id, initialCategory])}
      task={isTask}
      initialType={initialType}
      initialDescription={description}
      initialPlaceId={place?.id}
      initialLocation={place?.location}
      initialCategory={initialCategory}
    />
  );
}
