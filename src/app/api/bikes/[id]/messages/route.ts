import { randomUUID } from "node:crypto";
import { updateDatabase } from "@/lib/db/store";
import type { BikeMessage } from "@/types/bike";
import { ApiError, json } from "../../../_http";
import { rateLimited } from "../../../_rate-limit";
import { actor } from "../../../_session";
import { invalid, readObject, requiredString } from "../../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function POST(request: Request, context: Context): Promise<Response> {
  return rateLimited(request, async () => {
    const { id } = await context.params;
    const body = await readObject(request);
    const kind: BikeMessage["kind"] = body.kind === "move_request" ? "move_request" : "reminder";
    const content = requiredString(body.content, "留言内容", 200);
    if (content.length < 2) invalid("留言内容至少 2 个字。");

    const now = new Date().toISOString();
    const message: BikeMessage = {
      id: randomUUID(),
      kind,
      status: kind === "move_request" ? "pending" : "handled",
      content,
      createdAt: now,
    };

    await updateDatabase((db) => {
      const bike = (db.bikes ?? []).find((entry) => entry.id === id);
      if (!bike) throw new ApiError(404, "bike_not_found", "找不到这辆车的档案信息。");
      bike.messages = [message, ...(bike.messages ?? [])];
      (db.claimNotices ??= []).push({
        id: randomUUID(),
        recipient: bike.ownerId,
        itemId: bike.id,
        title: `${bike.color}${bike.brand}`,
        text: kind === "move_request"
          ? `收到挪车提醒：「${content.slice(0, 60)}」`
          : `有人扫描你的车辆二维码留言：「${content.slice(0, 60)}」`,
        createdAt: now,
      });
    });

    return json({ ok: true, message }, 201);
  }, { group: "bike_msg", sessionLimit: 20, ipLimit: 80 });
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const body = await readObject(request);
    const messageId = requiredString(body.messageId, "消息编号", 80);

    const now = new Date().toISOString();
    await updateDatabase((db) => {
      const bike = (db.bikes ?? []).find((entry) => entry.id === id);
      if (!bike) throw new ApiError(404, "bike_not_found", "找不到这辆车的档案信息。");
      const ownerKey = `${viewer.session}:loser`;
      const isStudentOwner = viewer.role !== "admin"
        && (bike.ownerId === ownerKey || bike.ownerId === "demo:loser");
      if (!isStudentOwner) {
        throw new ApiError(403, "bike_forbidden", "仅车主本人可确认挪车。");
      }
      const msg = (bike.messages ?? []).find((m) => m.id === messageId);
      if (!msg) throw new ApiError(404, "message_not_found", "找不到这条提醒。");
      if (msg.kind !== "move_request") {
        throw new ApiError(400, "not_move_request", "该消息不是挪车提醒，无需确认挪车。");
      }
      // Idempotent repeat: confirming an already handled or admin-closed reminder NEVER touches other violations.
      if (msg.status === "handled" || msg.status === "admin_closed") return;
      msg.status = "handled";
      msg.handledAt = now;

      // Strict 1-to-1 closure: ONLY close the exact violation linked to this specific reminder.
      if (msg.violationId) {
        const linked = (db.violations ?? []).find(
          (v) => v.id === msg.violationId && v.status === "notified",
        );
        if (linked) {
          linked.status = "resolved";
          linked.resolvedAt = now;
          linked.resolutionNote = "车主已响应对应挪车提醒并确认移走";
        }
      }
    });

    return json({ ok: true });
  }, { group: "bike_msg", sessionLimit: 30, ipLimit: 120 });
}
