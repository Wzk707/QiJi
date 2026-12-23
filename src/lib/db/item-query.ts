import { campusDay, normalizeText, searchTerms } from "@/lib/db/item-text";
import { formatItemLocation, type Item, type ItemListResponse, type ItemsQuery, type StoredItem } from "@/types/api";

function byNewest(a: Item, b: Item): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

export function listItems(records: StoredItem[], query: ItemsQuery): Item[] {
  const q = query.q ?? "";
  const terms = searchTerms(q);
  const daysAgo = q.includes("前天") ? 2 : q.includes("昨天") ? 1 : q.includes("今天") ? 0 : null;
  const date = daysAgo === null ? null : campusDay(Date.now() - daysAgo * 86_400_000);
  return records.map(({ item }) => item).filter((item) => {
    if (query.type && item.type !== query.type) return false;
    if (query.location && item.location !== query.location) return false;
    if (query.campusPlaceId && item.campusPlaceId !== query.campusPlaceId) return false;
    if (query.category && item.category !== query.category) return false;
    if (query.status && item.status !== query.status) return false;
    if (date && campusDay(item.occurredAt) !== date) return false;
    const fields = [item.title, item.description, item.location, formatItemLocation(item), item.category, item.color, ...item.tags].map(normalizeText);
    return terms.every((term) => fields.some((field) => field.includes(normalizeText(term))));
  }).sort(byNewest);
}

/** Explicit pagination only: callers omitting `limit` keep receiving the complete list. */
export function listItemsPage(records: StoredItem[], query: ItemsQuery): ItemListResponse {
  const sorted = listItems(records, query);
  const total = sorted.length;
  const limit = query.limit;
  if (limit === undefined) return { items: sorted, total };
  let start = 0;
  if (query.cursor) {
    let cursor: [string, string] | undefined;
    try {
      const parsed: unknown = JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8"));
      if (Array.isArray(parsed) && typeof parsed[0] === "string" && typeof parsed[1] === "string") {
        cursor = [parsed[0], parsed[1]];
      }
    } catch {
      cursor = undefined;
    }
    if (!cursor) throw new RangeError("invalid_cursor");
    const [createdAt, id] = cursor;
    const index = sorted.findIndex((item) => item.createdAt < createdAt || (item.createdAt === createdAt && item.id < id));
    start = index === -1 ? sorted.length : index;
  }
  const page = sorted.slice(start, start + limit);
  const hasMore = start + page.length < total;
  const last = page.at(-1);
  return {
    items: page,
    total,
    hasMore,
    nextCursor: hasMore && last ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url") : null,
  };
}
