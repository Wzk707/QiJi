import { CAMPUS_PLACES, campusPlace, type CampusZone, type CampusPlaceId } from "@/types/api";
import type { ParkingZoneStat } from "@/types/bike";
import { computeParkingZoneStats } from "./parking-zones";
import { readDatabase } from "./db/store";
import { seedSharedBikes } from "./db/seed";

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
  registeredBikesCount: number;
  lostCount: number;
  recoveredCount: number;
  recoveryRate: number;
  pendingViolationsCount: number;
  totalViolationsCount: number;
  averageMatchDurationMs: number | null;
  locations: { label: string; count: number }[];
  objects: { label: string; count: number }[];
  parkingHeatRanking: ParkingZoneStat[];
  zonePlaces: ZonePlaceStat[];
}

export async function campusDashboard(): Promise<CampusDashboard> {
  const { items, bikes = [], violations = [], sharedBikes } = await readDatabase();
  const monthFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "long" });
  const now = new Date();
  const month = monthFormat.format(now);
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
    increment(objects, item.category);
    if (item.type === "lost") {
      increment(locations, campusPlace(item.campusPlaceId)?.label ?? item.location);
    }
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

  const lostItems = items.filter(({ item }) => item.type === "lost");
  const recoveredCount = items.filter(({ item }) => item.status === "resolved").length;
  const lostCount = lostItems.length;
  const recoveryRate = items.length ? Math.round((100 * recoveredCount) / items.length) : 0;
  const pool = sharedBikes?.length ? sharedBikes : seedSharedBikes();
  const parkingZones = computeParkingZoneStats(items, bikes, violations, pool);
  const parkingHeatRanking = [...parkingZones].sort((a, b) => (b.occupied + b.pendingViolationsCount) - (a.occupied + a.pendingViolationsCount)).slice(0, 6);

  return {
    month,
    updatedAt: now.toISOString(),
    totalItems: items.length,
    mappedPlaceItems,
    unmappedPlaceItems: items.length - mappedPlaceItems,
    registeredBikesCount: bikes.length,
    lostCount,
    recoveredCount,
    recoveryRate,
    pendingViolationsCount: violations.filter((v) => v.status === "pending").length,
    totalViolationsCount: violations.length,
    averageMatchDurationMs: matchSamples ? Math.round(matchTime / matchSamples) : null,
    locations: ranking(locations),
    objects: ranking(objects),
    parkingHeatRanking,
    zonePlaces,
  };
}
