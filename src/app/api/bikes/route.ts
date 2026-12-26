import { randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { maskFrameNumber } from "@/lib/parking-zones";
import { campusPlace, ITEM_CATEGORIES } from "@/types/api";
import type { BikeProfile, OwnerBikeProfile } from "@/types/bike";
import { json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { IMAGE_JSON_LIMIT, choice, invalid, publicImage, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

function toOwnerView(bike: BikeProfile): OwnerBikeProfile {
  return {
    id: bike.id,
    brand: bike.brand,
    vehicleType: bike.vehicleType,
    color: bike.color,
    imageUrl: bike.imageUrl,
    parkingZoneId: bike.parkingZoneId,
    parkingZoneLabel: bike.parkingZoneLabel,
    maskedFrameNumber: maskFrameNumber(bike.frameNumber),
    messages: bike.messages ?? [],
    createdAt: bike.createdAt,
  };
}

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const viewer = await actor(request);
    const { bikes = [] } = await readDatabase();
    const ownerKey = `${viewer.session}:loser`;
    const visible = viewer.role === "admin"
      ? bikes
      : bikes.filter((b) => b.ownerId === ownerKey || b.id === "demo-bike-giant-01");
    return json({ bikes: visible.map(toOwnerView) });
  }, request);
}

export function POST(request: Request): Promise<Response> {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const body = await readObject(request, IMAGE_JSON_LIMIT);
    const brand = requiredString(body.brand, "车辆品牌型号", 60);
    const vehicleType = choice(body.vehicleType, ITEM_CATEGORIES, "车辆类型");
    const color = requiredString(body.color, "车辆颜色", 30);
    const frameNumber = requiredString(body.frameNumber, "车架号", 40);
    if (frameNumber.length < 4) invalid("车架号至少填写 4 位（或后四位）。");
    const imageUrl = publicImage(body.imageUrl);
    const place = body.parkingZoneId ? campusPlace(body.parkingZoneId) : undefined;
    if (body.parkingZoneId !== undefined && body.parkingZoneId !== "" && !place) {
      invalid("常用停放区不存在。");
    }

    const bike: BikeProfile = {
      id: randomUUID(),
      ownerId: `${viewer.session}:loser`,
      brand,
      vehicleType,
      color,
      imageUrl,
      frameNumber,
      parkingZoneId: place?.id,
      parkingZoneLabel: place?.label,
      messages: [],
      createdAt: new Date().toISOString(),
    };

    await updateDatabase((db) => {
      (db.bikes ??= []).unshift(bike);
      if (db.bikes.length > 200) db.bikes = db.bikes.slice(0, 200);
    });

    return json({ bike: toOwnerView(bike) }, 201);
  }, { group: "bike_write", sessionLimit: 20, ipLimit: 80 });
}
