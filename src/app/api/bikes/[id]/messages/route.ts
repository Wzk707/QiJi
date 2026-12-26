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
      bike.messages = [message, ...(bike.messages ?? [])].slice(0, 50);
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
      const ownsBike = bike.ownerId === viewer.id
        || (viewer.role === "loser" && bike.ownerId === "demo:loser")
        || viewer.role === "admin";
      if (!ownsBike) throw new ApiError(403, "bike_forbidden", "仅车主本人可确认挪车。");
      const msg = (bike.messages ?? []).find((m) => m.id === messageId);
      if (!msg) throw new ApiError(404, "message_not_found", "找不到这条提醒。");
      msg.status = "handled";
      msg.handledAt = now;

      // Also resolve any active notified violation linked to this bike.
      for (const v of db.violations ?? []) {
        if (v.linkedBikeId === bike.id && v.status === "notified") {
          v.status = "resolved";
          v.resolvedAt = now;
          v.resolutionNote = "车主已响应挪车提醒并确认移走";
        }
      }
    });

    return json({ ok: true });
  }, { group: "bike_msg", sessionLimit: 30, ipLimit: 120 });
}
