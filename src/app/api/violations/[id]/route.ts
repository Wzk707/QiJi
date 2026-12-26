import { randomUUID } from "node:crypto";
import { updateDatabase } from "@/lib/db/store";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";
import { optionalString, readObject } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    const { id } = await context.params;
    let body: Record<string, unknown> = {};
    try {
      body = await readObject(request);
    } catch {
      // Allow empty PATCH body for quick resolve backward-compatibility.
    }
    const action = body.action === "notify" ? "notify" : "resolve";
    const linkedBikeId = optionalString(body.linkedBikeId, "关联车辆", 80);
    const resolutionNote = optionalString(body.resolutionNote, "处理备注", 180);

    const updated = await updateDatabase((db) => {
      const target = (db.violations ?? []).find((v) => v.id === id);
      if (!target) throw new ApiError(404, "violation_not_found", "找不到这条违规停放记录。");
      const now = new Date().toISOString();

      if (action === "notify" && target.status === "pending") {
        target.status = "notified";
        target.notifiedAt = now;
        if (linkedBikeId) {
          const bike = (db.bikes ?? []).find((b) => b.id === linkedBikeId);
          if (bike) {
            target.linkedBikeId = bike.id;
            bike.messages = [
              {
                id: randomUUID(),
                kind: "move_request" as const,
                status: "pending" as const,
                content: `保卫处提醒：位于「${target.locationLabel}」存在${target.violationType}，请尽快挪车。`,
                createdAt: now,
              },
              ...(bike.messages ?? []),
            ].slice(0, 50);
          }
        }
        return target;
      }

      if (target.status !== "resolved") {
        target.status = "resolved";
        target.resolvedAt = now;
        target.resolutionNote = resolutionNote || "管理员已核查处理完毕";
      }
      return target;
    });
    return json({ violation: updated });
  }, request);
}
