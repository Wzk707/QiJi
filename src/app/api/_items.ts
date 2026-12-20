import type { StoredItem } from "@/types/api";
import { ApiError } from "./_http";

export function findItem(items: StoredItem[], id: string): StoredItem {
  const stored = items.find(({ item }) => item.id === id);
  if (!stored) throw new ApiError(404, "item_not_found", "找不到这条物品记录。");
  return stored;
}
