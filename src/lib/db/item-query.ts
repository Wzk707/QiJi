import { publicItem } from "./public-item";
import { campusDay, normalizeText, searchTerms } from "@/lib/db/item-text";
import { formatItemLocation, type Item, type ItemsQuery, type StoredItem } from "@/types/api";

export function listItems(records: StoredItem[], query: ItemsQuery): Item[] {
  const q = query.q ?? "";
  const terms = searchTerms(q);
  const daysAgo = q.includes("前天") ? 2 : q.includes("昨天") ? 1 : q.includes("今天") ? 0 : null;
  const date = daysAgo === null ? null : campusDay(Date.now() - daysAgo * 86_400_000);
  return records.map(publicItem).filter((item) => {
    if (query.type && item.type !== query.type) return false;
    if (query.location && item.location !== query.location) return false;
    if (query.campusPlaceId && item.campusPlaceId !== query.campusPlaceId) return false;
    if (query.category && item.category !== query.category) return false;
    if (query.status && item.status !== query.status) return false;
    if (date && campusDay(item.occurredAt) !== date) return false;
    const fields = [item.title, item.description, item.location, formatItemLocation(item), item.category, item.color, ...item.tags].map(normalizeText);
    return terms.every((term) => fields.some((field) => field.includes(normalizeText(term))));
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
