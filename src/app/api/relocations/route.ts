import { randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { embed } from "@/lib/ai/embedding";
import { campusPlace } from "@/types/api";
import { summary, type StoredRelocation } from "@/types/relocation";
import { ApiError, json, respond } from "../_http";
import { actor } from "../_session";
import { choice, IMAGE_JSON_LIMIT, imageDataUrl, invalid, optionalString, readObject, requiredString } from "../_validation";
import { rateLimited } from "../_rate-limit";

export function GET(request:Request) {
  return respond(async()=>json({notices:((await readDatabase()).relocations??[]).filter(r=>!r.withdrawn).map(summary)}),request);
}

function photos(value:unknown) {
  if(!Array.isArray(value)||value.length>3) invalid("每组最多上传三张现场照片。");
  return value.map(photo=>imageDataUrl(requiredString(photo,"现场照片",IMAGE_JSON_LIMIT)));
}

export function POST(request:Request) {
  return rateLimited(request,async()=>{
    await actor(request,"admin");
    const body = await readObject(request,6*IMAGE_JSON_LIMIT);
    const place = campusPlace(body.placeId);
    if(!place) invalid("请选择原停放地点。");
    const count = body.count;
    if(typeof count!=="number" || !Number.isSafeInteger(count) || count<1 || count>9999) invalid("请输入实际迁移数量。");
    const date = Date.parse(requiredString(body.movedAt,"迁移时间",40));
    if(!Number.isFinite(date)||date>Date.now()) invalid("请填写已发生的迁移时间。");
    const movedAt = new Date(date).toISOString();
    const detail = optionalString(body.detail,"具体位置",60)??"";
    const destination = requiredString(body.destination,"暂存地点",80);
    const reason = requiredString(body.reason,"迁移原因",100);
    const before = photos(body.before);
    const after = photos(body.after);
    if(!before.length || !after.length) invalid("迁移前后请各附至少一张现场照片。");
    const selected = body.ticketIds ?? [];
    if(!Array.isArray(selected) || selected.some(id=>typeof id!=="string") || new Set(selected).size!==selected.length)
      invalid("请核对关联工单。");
    const ticketIds = selected as string[];
    const vectors = await Promise.all([...before,...after].map(async image=>
      process.env.DASHSCOPE_API_KEY?.trim() ? (await embed({image}))??null : null));
    const batch:StoredRelocation = {id:randomUUID(), placeId:place.id, detail,destination,count,reason,movedAt,
      publishedAt:new Date().toISOString(),before,after,vectors,ticketIds};
    const saved = await updateDatabase(db=>{
      const list = db.relocations ??= [];
      const prior = list.find(r=>r.movedAt===movedAt && r.placeId===place.id && r.detail===detail &&
        r.destination===destination && r.count===count && r.reason===reason && r.before[0]===before[0]);
      if(prior){
        if(prior.withdrawn || JSON.stringify(prior.ticketIds??[])!==JSON.stringify(ticketIds))
          throw new ApiError(409,"duplicate_batch","已有相同批次，请刷新核对。");
        return summary(prior);
      }
      const verified = new Set<string>();
      for(const id of ticketIds){
        const ticket = db.violations?.find(v=>v.id===id);
        if(!ticket || ticket.status==="resolved" || ticket.campusPlaceId!==place.id)
          throw new ApiError(409,"ticket_changed","关联工单已变化，请刷新核对。");
        ticket.status="resolved";
        ticket.resolvedAt=batch.publishedAt;
        ticket.resolutionNote="已核实并随迁移批次处理";
        if(!ticket.linkedBikeId) continue;
        const bike=db.bikes?.find(b=>b.id===ticket.linkedBikeId);
        if(!bike) throw new ApiError(409,"bike_changed","关联车辆已变化，请重新核实。");
        verified.add(bike.id);
        for(const msg of bike.messages){
          if(msg.violationId===id && msg.kind==="move_request" && (!msg.status||msg.status==="pending")){
            msg.status="admin_closed";
            msg.handledAt=batch.publishedAt;
          }
        }
      }
      if(verified.size>count) invalid("关联车辆超过迁移数量。");
      batch.bikeIds=[...verified];
      list.unshift(batch);
      list.sort((a,b)=>b.movedAt.localeCompare(a.movedAt));
      return summary(batch);
    });
    return json(saved,201);
  },{group:"relocations"});
}

export function PATCH(request:Request){
  return respond(async()=>{
    await actor(request,"admin");
    const body=await readObject(request);
    const action=choice(body.action,["correct","withdraw","end"],"公告操作");
    const id=requiredString(body.id,"公告编号",80);
    const expected=requiredString(body.revision,"公告版本",40);
    const result=await updateDatabase(db=>{
      const r=db.relocations?.find(b=>b.id===id);
      if(!r || r.withdrawn || (r.updatedAt??r.publishedAt)!==expected || (r.ended&&action!=="withdraw"))
        throw new ApiError(409,"changed","公告已变化，请刷新后再操作。");
      const at=new Date(Math.max(Date.now(),Date.parse(expected)+1)).toISOString();
      (r.history??=[]).push({at,action,destination:r.destination,count:r.count,reason:r.reason});
      if(action==="withdraw") r.withdrawn=true;
      if(action==="end") r.ended=true;
      if(action==="correct"){
        r.destination=requiredString(body.destination,"暂存地点",80);
        r.reason=requiredString(body.reason,"迁移原因",100);
        const n=body.count;
        if(typeof n!=="number" || !Number.isSafeInteger(n)||n<Math.max(1,r.bikeIds?.length??0)||n>9999)
          invalid("请核对数量，不能少于已关联车辆数。");
        r.count=n;
      }
      r.updatedAt=at;
      return summary(r);
    });
    return json(result);
  },request);
}
