import { readDatabase } from "@/lib/db/store";
import { CAMPUS_LOCATIONS, ITEM_CATEGORIES, type StatsSummary } from "@/types/api";
import { json, respond } from "../_http";

export const runtime = "nodejs";

function counts<T extends string>(keys: readonly T[]): Record<T, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;
}

export function GET(): Promise<Response> {
  return respond(async () => {
    const { items } = await readDatabase();
    const byLocation = counts(CAMPUS_LOCATIONS);
    const byCategory = counts(ITEM_CATEGORIES);
    let resolvedCount = 0;
    let matchSamples = 0;
    let matchTime = 0;
    for (const { item, firstMatchedAt } of items) {
      byLocation[item.location]++;
      byCategory[item.category]++;
      if (item.status === "resolved") resolvedCount++;
      if (firstMatchedAt) {
        matchSamples++;
        matchTime += Math.max(0, Date.parse(firstMatchedAt) - Date.parse(item.createdAt));
      }
    }
    return json<StatsSummary>({
      totalItems: items.length,
      resolvedCount,
      resolveRate: items.length ? resolvedCount / items.length : 0,
      averageMatchDurationMs: matchSamples ? Math.round(matchTime / matchSamples) : null,
      byLocation,
      byCategory,
    });
  });
}
