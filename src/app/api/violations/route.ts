import { embed } from "@/lib/ai/embedding";
import { randomUUID } from "node:crypto";
import { publicViolation } from "@/lib/db/public-governance";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { campusPlace } from "@/types/api";
import { VIOLATION_TYPES, type ParkingViolation } from "@/types/bike";
import { json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { IMAGE_JSON_LIMIT, choice, invalid, optionalString, publicImage, readObject } from "../_validation";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const { violations = [] } = await readDatabase();
    if (new URL(request.url).searchParams.get("scope")==="mine") {
      const user=await actor(request);
      const mine=violations.flatMap(v=>[v,...(v.reports??[])]
        .filter(r=>r.reporterId===user.session+":loser" || r.reporterId===user.session+":finder")
        .slice(0,1).map(r=>publicViolation({...r,id:v.id,status:v.status,resolvedAt:v.resolvedAt,notifiedAt:v.notifiedAt,resolutionNote:v.resolutionNote})));
      return json({violations:mine});
    }
    return json({ violations: violations.map(publicViolation) });
  }, request);
}

export function POST(request: Request): Promise<Response> {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    const violationType = choice(body.violationType, VIOLATION_TYPES, "违规类型");
    const place = body.campusPlaceId ? campusPlace(body.campusPlaceId) : undefined;
    if (body.campusPlaceId !== undefined && body.campusPlaceId !== "" && !place) {
      invalid("所选停放地点不存在。");
    }
    const customLabel = optionalString(body.locationLabel, "具体位置", 100);
    const locationLabel = [place?.label, customLabel].filter(Boolean).join(" · ");
    if (!locationLabel) invalid("请选择停放地点或填写具体位置。");
    const description = optionalString(body.description, "情况说明", 300);
    const imageUrl = publicImage(body.imageUrl);

    const violation: ParkingViolation = {
      id: randomUUID(),
      reporterId: viewer.id,
      campusPlaceId: place?.id,
      locationLabel,
      violationType,
      description,
      imageUrl,
      photoVector: imageUrl && process.env.DASHSCOPE_API_KEY?.trim()
        ? await embed({image: imageUrl}) : undefined,
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    await updateDatabase((db) => {
      (db.violations ??= []).unshift(violation);
    });

    return json({ violation: publicViolation(violation) }, 201);
  }, { group: "violation_write", sessionLimit: 20, ipLimit: 80 });
}
