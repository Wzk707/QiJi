import { CAMPUS_PLACES, campusPlace, type CampusZone, type CampusPlaceId } from "@/types/api";
import { itemKind } from "./ai/features";
import { readDatabase } from "./db/store";

export interface ZonePlaceStat {
  id: CampusPlaceId;
  zone: CampusZone;
  label: string;
  count: number;
  openCount: number;
}

export interface CampusDashboard {
  month: string;
  updatedAt: string;
  totalItems: number;
  mappedPlaceItems: number;
  unmappedPlaceItems: number;
  demoCount: number;
  monthlyLost: number;
  monthlyRecovered: number;
  totalRecovered: number;
  averageMatchDurationMs: number | null;
  locations: { label: string; count: number }[];
  objects: { label: string; count: number }[];
  zonePlaces: ZonePlaceStat[];
  simulated: boolean;
}

export async function campusDashboard(): Promise<CampusDashboard> {
  const { items } = await readDatabase();
  const monthFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "long" });
  const now = new Date();
  const month = monthFormat.format(now);
  const monthly = items.filter(({ item }) => monthFormat.format(new Date(item.createdAt)) === month);
  const locations = new Map<string, number>();
  const objects = new Map<string, number>();
  const placeTotals = new Map<CampusPlaceId, { count: number; openCount: number }>();
  let matchSamples = 0;
  let matchTime = 0;
  let mappedPlaceItems = 0;
  function increment(counts: Map<string, number>, label: string) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  for (const { item, firstMatchedAt } of items) {
    if (firstMatchedAt) {
      matchSamples++;
      matchTime += Math.max(0, Date.parse(firstMatchedAt) - Date.parse(item.createdAt));
    }
    if (item.campusPlaceId) {
      mappedPlaceItems++;
      const entry = placeTotals.get(item.campusPlaceId) ?? { count: 0, openCount: 0 };
      entry.count++;
      if (item.status !== "resolved" && item.status !== "claimed") entry.openCount++;
      placeTotals.set(item.campusPlaceId, entry);
    }
    if (item.type !== "lost") continue;
    increment(locations, campusPlace(item.campusPlaceId)?.label ?? item.location);
    increment(objects, itemKind(item.title)?.kind.name ?? item.title);
  }
  function ranking(counts: Map<string, number>) {
    return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 5);
  }
  const zonePlaces: ZonePlaceStat[] = CAMPUS_PLACES.map((place) => {
    const stat = placeTotals.get(place.id);
    return {
      id: place.id,
      zone: place.zone,
      label: place.label,
      count: stat?.count ?? 0,
      openCount: stat?.openCount ?? 0,
    };
  });
  const demoCount = items.filter(({ item }) => item.isDemo).length;
  const monthlyLostItems = monthly.filter(({ item }) => item.type === "lost");
  return {
    month,
    updatedAt: now.toISOString(),
    totalItems: items.length,
    mappedPlaceItems,
    unmappedPlaceItems: items.length - mappedPlaceItems,
    demoCount,
    monthlyLost: monthlyLostItems.length,
    monthlyRecovered: monthlyLostItems.filter(({ item }) => item.status === "resolved").length,
    totalRecovered: items.filter(({ item }) => item.status === "resolved").length,
    averageMatchDurationMs: matchSamples ? Math.round(matchTime / matchSamples) : null,
    simulated: demoCount > 0,
    locations: ranking(locations),
    objects: ranking(objects),
    zonePlaces,
  };
}
