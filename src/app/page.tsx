import { CampusBoard } from "@/components/campus-board";
import { listItemsPage } from "@/lib/db/item-query";
import { readDatabase } from "@/lib/db/store";
import {
  CAMPUS_LOCATIONS, ITEM_CATEGORIES, ITEM_PAGE_SIZE, ITEM_STATUSES, POST_TYPES, campusPlace, type ItemsQuery,
} from "@/types/api";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const initialQuery: ItemsQuery = {
    type: POST_TYPES.find((value) => value === params.type),
    location: CAMPUS_LOCATIONS.find((value) => value === params.location),
    campusPlaceId: campusPlace(params.campusPlaceId)?.id,
    category: ITEM_CATEGORIES.find((value) => value === params.category),
    status: ITEM_STATUSES.find((value) => value === params.status),
    q: typeof params.q === "string" ? params.q.trim().slice(0, 160) : undefined,
  };
  const { items } = await readDatabase();
  const initialData = listItemsPage(items, { ...initialQuery, limit: ITEM_PAGE_SIZE });
  return (
    <CampusBoard
      key={JSON.stringify(initialQuery)}
      initialQuery={initialQuery}
      initialData={initialData}
    />
  );
}
