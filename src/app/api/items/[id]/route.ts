import { readDatabase, updateDatabase } from "@/lib/db/store";
import { ITEM_STATUSES, type ItemResponse, type ItemStatus } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";
import { choice, readObject } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

const transitions: Record<ItemStatus, ItemStatus[]> = {
  open: ["verifying"],
  verifying: ["open", "resolved"],
  resolved: [],
};

export function GET(_request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { items } = await readDatabase();
    return json<ItemResponse>({ item: findItem(items, id).item });
  });
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { status: input } = await readObject(request);
    const status = choice(input, ITEM_STATUSES, "物品状态");
    const item = await updateDatabase(({ items, claims }) => {
      const { item } = findItem(items, id);
      if (item.status === status) return item;
      if (!transitions[item.status].includes(status)) {
        throw new ApiError(409, "invalid_status_transition", "请先完成核验，再确认交接。");
      }
      const pending = claims.filter((claim) => claim.itemId === id && claim.status === "pending");
      if (status !== "open" && pending.length === 0) {
        throw new ApiError(409, "claim_required", "请先提交认领申请，再处理交接。");
      }
      if (status !== "verifying" && (pending.length > 1 || pending.some((claim) => claim.method === "manual"))) {
        throw new ApiError(409, "claim_review_required", "请进入认领申请列表，逐条处理待复核的申请。");
      }
      item.status = status;
      item.updatedAt = new Date().toISOString();
      if (status !== "verifying") {
        for (const claim of pending) {
          claim.status = status === "resolved" ? "approved" : "rejected";
          claim.updatedAt = item.updatedAt;
        }
      }
      return item;
    });
    return json<ItemResponse>({ item });
  });
}
