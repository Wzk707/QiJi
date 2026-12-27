import { publicItem } from "@/lib/db/public-item";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { recordAudit } from "@/lib/domain/audit";
import { ITEM_STATUSES, type ItemResponse } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { findItem } from "../../_items";
import { actor, hasAdminCredential } from "../../_session";
import { choice, readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { items } = await readDatabase();
    return json<ItemResponse>({ item: publicItem(findItem(items, id)) });
  }, request);
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const body = await readObject(request);
    if (body.contactInfo !== undefined) {
      const contact = requiredString(body.contactInfo, "私密联系方式", 25);
      if (!/^(?:1\d{10}|[A-Za-z][A-Za-z0-9_-]{5,19})$/u.test(contact)) {
        throw new ApiError(400, "invalid_input", "请输入有效手机号或微信号。");
      }
      const result = await updateDatabase(database => {
        const record = findItem(database.items, id);
        const ownsAsStudent = viewer.role !== "admin"
          && (record.ownerId === viewer.id || record.ownerId === `${viewer.session}:finder` || record.ownerId === `${viewer.session}:loser`);
        if (!ownsAsStudent || record.item.type !== "found") {
          recordAudit({
            requestId, actorId: viewer.id, actorRole: viewer.role,
            action: "item.update_contact", resourceType: "item", resourceId: id, outcome: "denied",
          });
          throw new ApiError(403, "item_update_forbidden", "只有发布者可以修改联系方式。");
        }
        if (!["open", "verifying"].includes(record.item.status)) {
          throw new ApiError(409, "claim_closed", "认领通过后无法修改联系方式。");
        }
        const publicText = [record.item.title, record.item.description, ...(record.item.tags ?? [])].join(" ");
        if (publicText.includes(contact)) {
          throw new ApiError(400, "invalid_input", "私密联系方式请勿与公开描述重复。");
        }
        record.contactInfo = contact;
        record.item.updatedAt = new Date().toISOString();
        return { item: publicItem(record) };
      });
      recordAudit({
        requestId, actorId: viewer.id, actorRole: viewer.role,
        action: "item.update_contact", resourceType: "item", resourceId: id, outcome: "success",
      });
      return json<ItemResponse>(result);
    }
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
        throw new ApiError(403, "item_update_forbidden", "只有车主本人或已授权管理员可以更新这条寻车记录。");
      }
      if (nextStatus !== "resolved") {
        throw new ApiError(400, "invalid_status", "仅支持将寻车记录标记为已找回。");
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
    const response = await updateDatabase(database => {
      const record = findItem(database.items, id);
      const ownsAsStudent = viewer.role !== "admin"
        && (record.ownerId === viewer.id || record.ownerId === `${viewer.session}:finder` || record.ownerId === `${viewer.session}:loser`);
      if (!ownsAsStudent && !admin) {
        recordAudit({
          requestId, actorId: viewer.id, actorRole: viewer.role,
          action: "item.delete", resourceType: "item", resourceId: id, outcome: "denied",
        });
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
    });
    recordAudit({
      requestId, actorId: viewer.id, actorRole: viewer.role,
      action: "item.delete", resourceType: "item", resourceId: id, outcome: "success",
    });
    return json(response);
  }, request);
}
