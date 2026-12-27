import { CAMPUS_PLACES, campusPlace, type CampusZone, type CampusPlaceId } from "@/types/api";
import type { ParkingZoneStat } from "@/types/bike";
import { computeParkingZoneStats } from "./parking-zones";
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
  trend: { date:string; reported:number; closed:number }[];
  overdue:number;
  relocatedCount: number;
  registeredBikesCount: number;
  lostCount: number;
  recoveredCount: number;
  recoveryRate: number;
  pendingViolationsCount: number;
  notifiedViolationsCount: number;
  resolvedViolationsCount: number;
  totalViolationsCount: number;
  violationResolveRate: number | null;
  moveRequestTotal: number;
  moveRequestHandled: number;
  moveResponseRate: number | null;
  activeZombiesCount: number;
  clearedZombiesCount: number;
  totalZombiesCount: number;
  averageMatchDurationMs: number | null;
  locations: { label: string; count: number }[];
  violationHotspots: { label: string; count: number }[];
  objects: { label: string; count: number }[];
  parkingHeatRanking: ParkingZoneStat[];
  zonePlaces: ZonePlaceStat[];
}

export async function campusDashboard(): Promise<CampusDashboard> {
  const { items, bikes = [], violations = [], zombies = [], relocations = [] } = await readDatabase();
  const monthFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "long" });
  const now = new Date();
  const month = monthFormat.format(now);
  const locations = new Map<string, number>();
  const violationLocs = new Map<string, number>();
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
    increment(objects, item.category);
    if (item.type === "lost") {
      increment(locations, campusPlace(item.campusPlaceId)?.label ?? item.location);
    }
  }

  for (const v of violations) {
    if(v.campusPlaceId) {
      mappedPlaceItems++;
      const entry = placeTotals.get(v.campusPlaceId) ?? {count:0,openCount:0};
      entry.count++;
      if(v.status!=="resolved") entry.openCount++;
      placeTotals.set(v.campusPlaceId,entry);
    }
    increment(violationLocs, campusPlace(v.campusPlaceId)?.label ?? v.locationLabel);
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

  const pendingViolationsCount = violations.filter((v) => v.status === "pending").length;
  const notifiedViolationsCount = violations.filter((v) => v.status === "notified").length;
  const resolvedViolationsCount = violations.filter((v) => v.status === "resolved").length;
  const totalViolationsCount = violations.length;
  const violationResolveRate = totalViolationsCount > 0
    ? Math.round((100 * resolvedViolationsCount) / totalViolationsCount)
    : null;

  let moveRequestTotal = 0;
  let moveRequestHandled = 0;
  for (const bike of bikes) {
    for (const msg of bike.messages ?? []) {
      if (msg.kind === "move_request") {
        moveRequestTotal++;
        if (msg.status === "handled") moveRequestHandled++;
      }
    }
  }
  const moveResponseRate = moveRequestTotal > 0
    ? Math.round((100 * moveRequestHandled) / moveRequestTotal)
    : null;

  const clearedZombiesCount = zombies.filter((z) => z.stage === "cleared").length;
  const activeZombiesCount = zombies.length - clearedZombiesCount;

  const parkingZones = computeParkingZoneStats(items, bikes, violations);
  const parkingHeatRanking = [...parkingZones]
    .sort((a,b)=>b.pendingViolationsCount-a.pendingViolationsCount || b.totalViolationsCount-a.totalViolationsCount)
    .slice(0, 6);

  return {
    month,
    updatedAt: now.toISOString(),
    trend: Array.from({length:7},(_,i)=>{
      const start = Math.floor((now.getTime()+28800000)/86400000)*86400000-28800000-(6-i)*86400000;
      const onDay = (s?:string)=>!!s && Date.parse(s)>=start && Date.parse(s)<start+86400000;
      return {date:new Date(start+28800000).toISOString().slice(5,10),
        reported:violations.filter(v=>onDay(v.createdAt)).length,
        closed:violations.filter(v=>onDay(v.resolvedAt)).length};
    }),
    overdue:violations.filter(v=>v.status!=="resolved" && now.getTime()-Date.parse(v.createdAt)>=86400000).length,
    totalItems: violations.length,
    mappedPlaceItems,
    unmappedPlaceItems: violations.length - mappedPlaceItems,
    relocatedCount: relocations.filter(r=>!r.withdrawn).reduce((n,r)=>n+r.count,0),
    registeredBikesCount: bikes.length,
    lostCount,
    recoveredCount,
    recoveryRate,
    pendingViolationsCount,
    notifiedViolationsCount,
    resolvedViolationsCount,
    totalViolationsCount,
    violationResolveRate,
    moveRequestTotal,
    moveRequestHandled,
    moveResponseRate,
    activeZombiesCount,
    clearedZombiesCount,
    totalZombiesCount: zombies.length,
    averageMatchDurationMs: matchSamples ? Math.round(matchTime / matchSamples) : null,
    locations: ranking(locations),
    violationHotspots: ranking(violationLocs),
    objects: ranking(objects),
    parkingHeatRanking,
    zonePlaces,
  };
}
