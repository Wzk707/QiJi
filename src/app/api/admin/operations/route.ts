import { createHash, randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { expiredClaim, type Operations } from "@/types/operations";
import { actor, isDemoModeEnabled } from "../../_session";
import { ApiError, json, respond } from "../../_http";
import { choice, invalid, readObject, requiredString } from "../../_validation";

// Fictional display records for the three built-in bikes only.
const examples = new Map([
  ["demo-bike-giant-01", {name:"林予安", department:"软件工程", number:"23****16"}],
  ["demo-bike-trek-02", {name:"陈思远", department:"土木工程", number:"24****32"}],
  ["demo-bike-xds-03", {name:"许知夏", department:"汉语言文学", number:"25****08"}],
]);

export function GET(request: Request) {
  return respond(async () => {
    const viewer = await actor(request, "admin");
    const { bikes = [], violations = [], relocations = [] } = await readDatabase();
    const events = new Map<string, Operations["fleet"][number]["events"]>();
    function add(id: string, at: string, title: string) {
      const list = events.get(id) ?? [];
      list.push({ at, title });
      events.set(id, list);
    }
    const tickets = violations.map(v => {
      if (v.linkedBikeId) {
        add(v.linkedBikeId, v.createdAt, v.violationType + " · " + v.locationLabel);
        if (v.resolvedAt) add(v.linkedBikeId, v.resolvedAt, "已结案 · " + v.locationLabel);
      }
      const last = v.patrol?.at(-1);
      return {
        id:v.id, status:v.status, createdAt:v.createdAt, campusPlaceId:v.campusPlaceId,
        locationLabel:v.locationLabel, violationType:v.violationType, linkedBikeId:v.linkedBikeId,
        mine:last?.operator === viewer.id,
        history:(v.patrol ?? []).map(({action, at, batch, note}) => ({ action, at, batch, note })),
      };
    });
    const moves = relocations.filter(r => !r.withdrawn).map(r => {
      for (const id of r.bikeIds ?? []) add(id, r.movedAt, "集中迁移 · " + r.destination);
      return { at:r.movedAt, count:r.count };
    });
    const demo = isDemoModeEnabled();
    const fleet = bikes.map(b => {
      add(b.id, b.createdAt, "车辆登记");
      for (const m of b.messages ?? []) {
        if (m.kind !== "move_request") continue;
        add(b.id, m.createdAt, m.violationId ? "工单通知挪车" : "扫码提醒挪车");
        if (m.handledAt && m.status === "handled") add(b.id, m.handledAt, "车主已挪走");
      }
      return {
        ownerCode:createHash("sha256").update("fleet-display:"+b.ownerId).digest("hex").slice(0,10).toUpperCase(),
        student:demo && b.ownerId.startsWith("demo:") ? examples.get(b.id) : undefined,
        pending:(b.messages ?? []).filter(m=>m.kind==="move_request" && (!m.status || m.status==="pending")).length,
        id:b.id, name:[b.color,b.brand,b.vehicleType].join(" "), zone:b.parkingZoneLabel ?? "",
        events:events.get(b.id)!.sort((a,b) => Date.parse(b.at)-Date.parse(a.at)),
      };
    });
    return json<Operations>({ now:Date.now(), tickets, fleet, moves });
  },request);
}

export function POST(request: Request) {
  return respond(async () => {
    const viewer = await actor(request, "admin");
    const body = await readObject(request);
    const action = choice(body.action, ["claim","release","finish"], "巡查操作");
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 20) invalid("请选择 1 至 20 张工单。");
    const ids = body.ids.map(id => requiredString(id,"工单",100));
    if (new Set(ids).size !== ids.length || (action !== "claim" && ids.length !== 1)) invalid("请逐单提交现场结果。");
    const note = action === "finish" ? requiredString(body.note,"现场结果",240) : undefined;
    return updateDatabase(db => {
      const targets = ids.map(id => {
        const ticket = db.violations?.find(v => v.id === id);
        if (!ticket || ticket.status === "resolved") throw new ApiError(409,"closed","工单已变化，请刷新。");
        const last = ticket.patrol?.at(-1);
        if (action === "claim") {
          if (last?.action === "claim" && !expiredClaim(last,Date.now())) throw new ApiError(409,"busy","已有人员领取，请刷新。");
        } else if (last?.action !== "claim" || last.operator !== viewer.id || last.batch !== body.batch) {
          throw new ApiError(409,"changed","任务已变化，请核对本人领取的任务。");
        }
        return ticket;
      });
      const at = new Date().toISOString();
      const batch = action === "claim" ? randomUUID() : targets[0].patrol!.at(-1)!.batch;
      for (const v of targets) (v.patrol ??= []).push({ action, at, batch, note, operator:viewer.id });
      return {batch,count:targets.length};
    }).then(result => json(result));
  },request);
}
