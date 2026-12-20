import { readDatabase, updateDatabase } from "@/lib/db/store";
import type { ItemResponse } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";
import { actor, hasAdminCredential } from "../../_session";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(_request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { items } = await readDatabase();
    return json<ItemResponse>({ item: findItem(items, id).item });
  });
}

export function PATCH() {
  return respond(async () => {
    throw new ApiError(409, "claim_flow_required", "请在认领流程中确认交接。");
  });
}

export function DELETE(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const admin = viewer.role === "admin" && hasAdminCredential(request);
    return json(await updateDatabase(database => {
      const record = findItem(database.items, id);
      if (record.ownerId !== viewer.id && !admin) {
        throw new ApiError(403, "item_delete_forbidden", "只有发布者或已授权管理员可以下架这条帖子。");
      }
      if (record.item.status === "resolved" || database.claims.some(claim => claim.itemId === id && claim.resolvedAt)) {
        throw new ApiError(409, "item_handoff_completed", "已完成交接的帖子不能下架。");
      }

      database.items = database.items.filter(({ item }) => item.id !== id);
      database.claims = database.claims.filter(claim => claim.itemId !== id);
      if (database.claimNotices) database.claimNotices = database.claimNotices.filter(notice => notice.itemId !== id);
      for (const task of database.agentTasks ?? []) {
        task.initial = task.initial.filter(match => match.itemId !== id);
        task.updates = task.updates.filter(match => match.itemId !== id);
      }
      return { deleted: true as const, itemId: id };
    }));
  });
}
