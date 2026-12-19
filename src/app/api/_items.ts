import type { StoredItem } from "@/types/api";
import { ApiError } from "./_http";

export function findItem(items: StoredItem[], id: string): StoredItem {
  const stored = items.find(({ item }) => item.id === id);
  if (!stored) throw new ApiError(404, "item_not_found", "找不到这条物品记录。");
  return stored;
}

export function findVerifiableItem(items: StoredItem[], id: string) {
  const stored = findItem(items, id);
  if (stored.item.type !== "found" || !stored.secretHint || stored.item.status === "resolved") {
    throw new ApiError(409, "verification_unavailable", "这条记录当前无法发起认领核验。");
  }
  return { item: stored.item, secretHint: stored.secretHint, contactInfo: stored.contactInfo };
}
