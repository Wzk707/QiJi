import { demoSession, sessionActorKey } from "../api/_session";
import { notFound } from "next/navigation";
import { readDatabase } from "@/lib/db/store";
import { PublishItem } from "@/components/publish-item";
import { CAMPUS_LOCATIONS, findCampusLandmark, ITEM_CATEGORIES, POST_TYPES, campusPlace } from "@/types/api";

export const metadata = { title: "发布车辆 · 骑迹" };

type PublishSearchParams = {
  bike?: string;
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
  if (params.bike) {
    const session = await demoSession();
    if (!session) notFound();
    const bike = (await readDatabase()).bikes?.find(b => b.id === params.bike &&
      (b.ownerId === sessionActorKey(session)+":loser" || b.id === "demo-bike-giant-01"));
    if (!bike) notFound();
    return <PublishItem key={bike.id} initialType="lost" initialTitle={bike.brand+" "+bike.vehicleType}
      initialColor={bike.color} initialCategory={ITEM_CATEGORIES.find(c=>c===bike.vehicleType)} initialPhoto={bike.imageUrl} />;
  }
  const isTask = params.task === "lost";
  const initialType = isTask ? "lost" : POST_TYPES.find((value) => value === params.type);
  const initialTitle = typeof params.title === "string" ? params.title.trim().slice(0, 90) : "";
  const description = typeof params.description === "string" ? params.description.trim().slice(0, 1000) : "";
  const initialColor = typeof params.color === "string" ? params.color.trim().slice(0, 30) : "";
  const place = campusPlace(params.place)
    ?? (typeof params.place === "string"
      ? findCampusLandmark(params.place)?.place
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
