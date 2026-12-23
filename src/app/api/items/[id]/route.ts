import { deleteUploadedImage, isUploadedImageUrl } from "@/lib/image-storage";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { recordAudit } from "@/lib/domain/audit";
import { ITEM_STATUSES, type ItemResponse } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";
import { actor, hasAdminCredential } from "../../_session";
import { choice, readObject } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { items } = await readDatabase();
    return json<ItemResponse>({ item: findItem(items, id).item });
  }, request);
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const body = await readObject(request);
    const nextStatus = choice(body.status, ITEM_STATUSES, "状态");
    const admin = viewer.role === "admin" && hasAdminCredential(request);
    const response = await updateDatabase(database => {
      const record = findItem(database.items, id);
      if (record.item.type !== "lost") {
        throw new ApiError(409, "claim_flow_required", "请在认领流程中确认交接。");
      }
      if (record.ownerId !== viewer.id && !admin) {
        recordAudit({
          requestId, actorId: viewer.id, actorRole: viewer.role,
          action: "item.update", resourceType: "item", resourceId: id, outcome: "denied",
        });
        throw new ApiError(403, "item_update_forbidden", "只有发布者或已授权管理员可以更新这条寻物启事。");
      }
      if (nextStatus !== "resolved") {
        throw new ApiError(400, "invalid_status", "仅支持将寻物启事标记为已找回。");
      }
      if (record.item.status === "resolved") return { item: record.item };
      record.item.status = "resolved";
      record.item.updatedAt = new Date().toISOString();
      return { item: record.item };
    });
    recordAudit({
      requestId, actorId: viewer.id, actorRole: viewer.role,
      action: "item.resolve", resourceType: "item", resourceId: id, outcome: "success",
      metadata: { status: nextStatus },
    });
    return json<ItemResponse>(response);
  }, request);
}

export function DELETE(request: Request, context: Context): Promise<Response> {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const admin = viewer.role === "admin" && hasAdminCredential(request);
    let removedImage: string | undefined;
    let imageStillReferenced = false;
    const response = await updateDatabase(database => {
      const record = findItem(database.items, id);
      if (record.ownerId !== viewer.id && !admin) {
        recordAudit({
          requestId, actorId: viewer.id, actorRole: viewer.role,
          action: "item.delete", resourceType: "item", resourceId: id, outcome: "denied",
        });
        throw new ApiError(403, "item_delete_forbidden", "只有发布者或已授权管理员可以下架这条帖子。");
      }
      if (record.item.status === "resolved" || database.claims.some(claim => claim.itemId === id && claim.resolvedAt)) {
        throw new ApiError(409, "item_handoff_completed", "已完成交接的帖子不能下架。");
      }
      removedImage = isUploadedImageUrl(record.item.imageUrl) ? record.item.imageUrl : undefined;

      database.items = database.items.filter(({ item }) => item.id !== id);
      database.claims = database.claims.filter(claim => claim.itemId !== id);
      if (database.claimNotices) database.claimNotices = database.claimNotices.filter(notice => notice.itemId !== id);
      for (const task of database.agentTasks ?? []) {
        task.initial = task.initial.filter(match => match.itemId !== id);
        task.updates = task.updates.filter(match => match.itemId !== id);
      }
      imageStillReferenced = Boolean(removedImage && database.items.some(({ item }) => item.imageUrl === removedImage));
      return { deleted: true as const, itemId: id };
    });
    if (removedImage && !imageStillReferenced) {
      await deleteUploadedImage(removedImage).catch(() => undefined);
    }
    recordAudit({
      requestId, actorId: viewer.id, actorRole: viewer.role,
      action: "item.delete", resourceType: "item", resourceId: id, outcome: "success",
    });
    return json(response);
  }, request);
}
