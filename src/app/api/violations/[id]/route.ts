import { duplicateReason } from "@/lib/db/duplicate-report";
import { randomUUID } from "node:crypto";
import { publicViolation } from "@/lib/db/public-governance";
import { updateDatabase } from "@/lib/db/store";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";
import { choice, invalid, optionalString, readObject } from "../../_validation";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    const { id } = await context.params;
    const body = await readObject(request);
    const action = choice(body.action, ["notify", "resolve", "merge","separate"], "处理操作");
    const duplicateId = optionalString(body.duplicateId, "重复工单", 80);
    const linkedBikeId = optionalString(body.linkedBikeId, "关联车辆", 80);
    const resolutionNote = optionalString(body.resolutionNote, "处理备注", 180);

    const updated = await updateDatabase((db) => {
      const target = (db.violations ?? []).find((v) => v.id === id);
      if (!target) throw new ApiError(404, "violation_not_found", "找不到这条违规停放记录。");
      const now = new Date().toISOString();

      if (action === "merge" || action==="separate") {
        const secondary = db.violations?.find(v => v.id === duplicateId);
        if (!secondary || !duplicateReason(target, secondary)) {
          throw new ApiError(409, "merge_conflict", "工单已变化，请刷新后重新核对。");
        }
        if(action==="separate"){
          (target.separateIds??=[]).push(secondary.id);
          (secondary.separateIds??=[]).push(target.id);
          return target;
        }
        if (secondary.patrol?.length) {
          throw new ApiError(409, "patrol_history", "请保留有巡查记录的工单，分别核实处理。");
        }
        target.separateIds=[...new Set([...(target.separateIds??[]),...(secondary.separateIds??[])])];
        const { reports = [], ...original } = secondary;
        target.reports = [...(target.reports ?? []), original, ...reports];
        db.violations = db.violations?.filter(v => v !== secondary);
        return target;
      }

      if (action === "notify") {
        if (target.status === "resolved") {
          throw new ApiError(409, "violation_already_resolved", "该工单已结案，无法再次发送挪车提醒。");
        }
        if (!linkedBikeId) {
          invalid("发送定向挪车提醒前，请先核实并选择目标登记车辆。");
        }
        // Idempotent repeat for the SAME verified bike; reject silent bike reassignment with 409.
        if (target.status === "notified") {
          if (target.linkedBikeId && target.linkedBikeId !== linkedBikeId) {
            throw new ApiError(409, "violation_already_notified", "该工单已通知过其他关联车辆，无法直接更改通知对象。");
          }
          return target;
        }
        const bike = (db.bikes ?? []).find((b) => b.id === linkedBikeId);
        if (!bike) {
          throw new ApiError(404, "bike_not_found", "所选登记车辆不存在，请重新核实。");
        }
        target.status = "notified";
        target.notifiedAt = now;
        target.linkedBikeId = bike.id;
        bike.messages = [
          {
            id: randomUUID(),
            kind: "move_request" as const,
            status: "pending" as const,
            violationId: target.id,
            content: `保卫处提醒：位于「${target.locationLabel}」存在${target.violationType}，请尽快挪车。`,
            createdAt: now,
          },
          ...(bike.messages ?? []),
        ];
        return target;
      }

      // Explicit resolve: close violation and atomically close its pending move_request as admin_closed
      // (so owner's pending badge clears without falsely inflating owner moveResponseRate).
      if (target.status !== "resolved") {
        target.status = "resolved";
        target.resolvedAt = now;
        target.resolutionNote = resolutionNote || "管理员已核查处理完毕";
        if (target.linkedBikeId) {
          const linkedBike = (db.bikes ?? []).find((b) => b.id === target.linkedBikeId);
          for (const msg of linkedBike?.messages ?? []) {
            if (msg.kind === "move_request" && msg.violationId === target.id && msg.status === "pending") {
              msg.status = "admin_closed";
              msg.handledAt = now;
            }
          }
        }
      }
      return target;
    });
    return json({ violation: publicViolation(updated) });
  }, request);
}
