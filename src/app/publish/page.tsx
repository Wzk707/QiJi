import { PublishItem } from "@/components/publish-item";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES, ITEM_CATEGORIES, POST_TYPES, campusPlace } from "@/types/api";

export const metadata = { title: "发布物品 · 智寻校园" };

type PublishSearchParams = {
  task?: string;
  type?: string;
  title?: string;
  description?: string;
  color?: string;
  place?: string;
  location?: string;
  category?: string;
  occurredAt?: string;
};

export default async function PublishPage({ searchParams }: { searchParams: Promise<PublishSearchParams> }) {
  const params = await searchParams;
  const isTask = params.task === "lost";
  const initialType = isTask ? "lost" : POST_TYPES.find((value) => value === params.type);
  const initialTitle = typeof params.title === "string" ? params.title.trim().slice(0, 90) : "";
  const description = typeof params.description === "string" ? params.description.trim().slice(0, 1000) : "";
  const initialColor = typeof params.color === "string" ? params.color.trim().slice(0, 30) : "";
  const place = campusPlace(params.place)
    ?? (typeof params.place === "string"
      ? CAMPUS_PLACES.find((item) => params.place!.includes(item.label.split("（")[0]))
        ?? (params.place.includes("图书馆") ? campusPlace("library") : undefined)
      : undefined);
  const initialLocation = place?.location
    ?? CAMPUS_LOCATIONS.find((value) => value === params.location)
    ?? (typeof params.place === "string"
      ? CAMPUS_LOCATIONS.find((value) => value !== "其他" && params.place!.includes(value))
      : undefined);
  const initialCategory = ITEM_CATEGORIES.find((value) => value === params.category);
  const initialOccurredAt = typeof params.occurredAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(params.occurredAt.trim())
    ? params.occurredAt.trim()
    : "";

  return (
    <PublishItem
      key={JSON.stringify([isTask, initialType, initialTitle, description, initialColor, place?.id, initialLocation, initialCategory, initialOccurredAt])}
      task={isTask}
      initialType={initialType}
      initialTitle={initialTitle}
      initialDescription={description}
      initialColor={initialColor}
      initialPlaceId={place?.id}
      initialLocation={initialLocation}
      initialCategory={initialCategory}
      initialOccurredAt={initialOccurredAt}
    />
  );
}
