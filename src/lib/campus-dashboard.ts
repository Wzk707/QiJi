import { campusPlace } from "@/types/api";
import { itemKind } from "./ai/features";
import { readDatabase } from "./db/store";

export interface CampusDashboard {
  month: string;
  monthlyLost: number;
  monthlyRecovered: number;
  totalRecovered: number;
  locations: {label:string; count:number}[];
  objects: {label:string; count:number}[];
  simulated: boolean;
}

export async function campusDashboard(): Promise<CampusDashboard> {
  const { items } = await readDatabase();
  const monthFormat = new Intl.DateTimeFormat("zh-CN", { timeZone:"Asia/Shanghai", year:"numeric", month:"long" });
  const month = monthFormat.format(new Date());
  const monthly = items.filter(({ item }) => monthFormat.format(new Date(item.createdAt)) === month);
  const locations = new Map<string, number>();
  const objects = new Map<string, number>();
  function increment(counts: Map<string, number>, label: string) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  for (const { item } of items) {
    if (item.type !== "lost") continue;
    increment(locations, campusPlace(item.campusPlaceId)?.label ?? item.location);
    increment(objects, itemKind(item.title)?.kind.name ?? item.title);
  }
  function ranking(counts: Map<string, number>) {
    return [...counts].map(([label, count]) => ({ label, count })).sort((a,b) => b.count - a.count).slice(0,5);
  }
  return {
    month, monthlyLost: monthly.length, monthlyRecovered: monthly.filter(({ item }) => item.status === "resolved").length,
    totalRecovered: items.filter(({ item }) => item.status === "resolved").length, simulated: items.some(({ item }) => item.isDemo),
    locations: ranking(locations), objects: ranking(objects),
  };
}
