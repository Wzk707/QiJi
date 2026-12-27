import { staffLabel } from "@/lib/domain/staff-label";
import { randomUUID } from "node:crypto";
import { publicZombie } from "@/lib/db/public-governance";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { campusPlace } from "@/types/api";
import type { ZombieBike } from "@/types/bike";
import { json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { IMAGE_JSON_LIMIT, invalid, optionalString, publicImage, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const database = await readDatabase();
    const zombies = [...(database.zombies ?? [])].sort((a, b) =>
      Number(a.stage === "cleared") - Number(b.stage === "cleared"));
    const scope=new URL(request.url).searchParams.get("scope");
    if(scope==="admin"){
      await actor(request,"admin");
      return json({zombies:zombies.map(z=>({...publicZombie(z),early:z.earlyTransfer ? {
        reason:z.earlyTransfer.reason,at:z.earlyTransfer.at,staff:staffLabel(z.earlyTransfer.operator),
      }:undefined}))});
    }
    if(scope==="student"){
      const user=await actor(request);
      return json({zombies:zombies.filter(z=>z.stage==="public_notice" || z.stage==="impounded" ||
        z.reporterId===user.session+":loser" || z.reporterId===user.session+":finder").map(publicZombie)});
    }
    return json({ zombies: zombies.map(publicZombie) });
  }, request);
}

export function POST(request: Request): Promise<Response> {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    const title = requiredString(body.title, "车辆描述", 90);
    const place = body.campusPlaceId ? campusPlace(body.campusPlaceId) : undefined;
    if (body.campusPlaceId !== undefined && body.campusPlaceId !== "" && !place) {
      invalid("所选停放地点不存在。");
    }
    const customLabel = optionalString(body.locationLabel, "具体位置", 100);
    const locationLabel = [place?.label, customLabel].filter(Boolean).join(" · ");
    if (!locationLabel) invalid("请选择停放点或填写具体位置。");
    const description = optionalString(body.description, "情况说明", 300);
    const imageUrl = publicImage(body.imageUrl);
    const now = new Date().toISOString();

    const zombie: ZombieBike = {
      id: randomUUID(),
      title,
      campusPlaceId: place?.id,
      locationLabel,
      description,
      imageUrl,
      stage: "reported",
      reporterId: viewer.id,
      createdAt: now,
      updatedAt: now,
    };

    await updateDatabase((db) => {
      const list = (db.zombies ??= []);
      list.unshift(zombie);
    });

    return json({ zombie: publicZombie(zombie) }, 201);
  }, { group: "zombie_write", sessionLimit: 20, ipLimit: 80 });
}
