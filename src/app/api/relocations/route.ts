import { randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { embed } from "@/lib/ai/embedding";
import { campusPlace } from "@/types/api";
import { summary, type StoredRelocation } from "@/types/relocation";
import { json, respond } from "../_http";
import { actor } from "../_session";
import { IMAGE_JSON_LIMIT, imageDataUrl, invalid, optionalString, readObject, requiredString } from "../_validation";
import { rateLimited } from "../_rate-limit";

export function GET(request:Request) {
  return respond(async()=>json({notices:((await readDatabase()).relocations??[]).map(summary)}),request);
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
    const vectors = await Promise.all([...before,...after].map(async image=>
      process.env.DASHSCOPE_API_KEY?.trim() ? (await embed({image}))??null : null));
    const batch:StoredRelocation = {id:randomUUID(), placeId:place.id, detail,destination,count,reason,movedAt,
      publishedAt:new Date().toISOString(),before,after,vectors};
    const saved = await updateDatabase(db=>{
      const list = db.relocations ??= [];
      const prior = list.find(r=>r.movedAt===movedAt && r.placeId===place.id && r.detail===detail &&
        r.destination===destination && r.count===count && r.reason===reason && r.before[0]===before[0]);
      if(prior) return summary(prior);
      list.unshift(batch);
      list.sort((a,b)=>b.movedAt.localeCompare(a.movedAt));
      return summary(batch);
    });
    return json(saved,201);
  },{group:"relocations"});
}
