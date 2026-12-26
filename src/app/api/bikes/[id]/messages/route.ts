import { randomUUID } from "node:crypto";
import { updateDatabase } from "@/lib/db/store";
import { ApiError, json } from "../../../_http";
import { rateLimited } from "../../../_rate-limit";
import { invalid, readObject, requiredString } from "../../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function POST(request: Request, context: Context): Promise<Response> {
  return rateLimited(request, async () => {
    const { id } = await context.params;
    const body = await readObject(request);
    const content = requiredString(body.content, "留言内容", 200);
    if (content.length < 2) invalid("留言内容至少 2 个字。");

    const now = new Date().toISOString();
    const message = { id: randomUUID(), content, createdAt: now };

    await updateDatabase((db) => {
      const bike = (db.bikes ?? []).find((entry) => entry.id === id);
      if (!bike) throw new ApiError(404, "bike_not_found", "找不到这辆车的档案信息。");
      bike.messages = [message, ...(bike.messages ?? [])].slice(0, 50);
      (db.claimNotices ??= []).push({
        id: randomUUID(),
        recipient: bike.ownerId,
        itemId: bike.id,
        title: `${bike.color}${bike.brand}`,
        text: `有人扫描你的车辆二维码留言：「${content.slice(0, 60)}」`,
        createdAt: now,
      });
    });

    return json({ ok: true, message }, 201);
  }, { group: "bike_msg", sessionLimit: 20, ipLimit: 80 });
}
