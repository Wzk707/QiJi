import { hasPrivateVerification } from "@/lib/db/verification";
import type { StoredItem } from "@/types/api";
import { ApiError } from "./_http";

export function findItem(items: StoredItem[], id: string): StoredItem {
  const stored = items.find(({ item }) => item.id === id);
  if (!stored) throw new ApiError(404, "item_not_found", "找不到这条物品记录。");
  return stored;
}

export function findClaimableItem(items: StoredItem[], id: string): StoredItem {
  const stored = findItem(items, id);
  if (stored.item.type !== "found" || stored.item.status === "resolved") {
    throw new ApiError(409, "claim_unavailable", "这条记录当前无法申请认领。");
  }
  return stored;
}

export function findVerifiableItem(items: StoredItem[], id: string) {
  const stored = findClaimableItem(items, id);
  if (!stored.secretHint || !hasPrivateVerification(stored.item, stored.secretHint)) {
    throw new ApiError(409, "verification_unavailable", "这件物品暂时缺少可自动核验的未公开线索，可以申请拾主复核。");
  }
  return { item: stored.item, secretHint: stored.secretHint, contactInfo: stored.contactInfo };
}
