import { embed } from "@/lib/ai/embedding";
import { randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { withIdempotency } from "@/lib/domain/idempotency";
import { maskFrameNumber } from "@/lib/parking-zones";
import { campusPlace, ITEM_CATEGORIES } from "@/types/api";
import type { BikeProfile, OwnerBikeProfile } from "@/types/bike";
import { ApiError, json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { IMAGE_JSON_LIMIT, choice, invalid, publicImage, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

function normalizeFrame(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function toOwnerView(bike: BikeProfile): OwnerBikeProfile {
  return {
    id: bike.id,
    brand: bike.brand,
    vehicleType: bike.vehicleType,
    color: bike.color,
    imageUrl: bike.imageUrl,
    parkingZoneId: bike.parkingZoneId,
    parkingZoneLabel: bike.parkingZoneLabel,
    sceneReady:Boolean(bike.sceneVector),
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
    const normalizedFrame = normalizeFrame(frameNumber);
    if (normalizedFrame.length < 4) invalid("车架号至少包含 4 位有效字母或数字。");
    const imageUrl = publicImage(body.imageUrl);
    const place = body.parkingZoneId ? campusPlace(body.parkingZoneId) : undefined;
    if (body.parkingZoneId !== undefined && body.parkingZoneId !== "" && !place) {
      invalid("常用停放区不存在。");
    }

    const ownerKey = `${viewer.session}:loser`;

    const result = await withIdempotency<{ bike: OwnerBikeProfile }>(
      request,
      `bikes:create:${ownerKey}`,
      { brand, vehicleType, color, imageUrl, matchScenes:body.matchScenes===true, frameNumber: normalizedFrame, parkingZoneId: place?.id ?? null },
      async (idempotency) => {
        const bike: BikeProfile = {
          id: randomUUID(),
          ownerId: ownerKey,
          brand,
          vehicleType,
          color,
          imageUrl,
          sceneVector: body.matchScenes===true && imageUrl?.startsWith("data:") && process.env.DASHSCOPE_API_KEY?.trim()
            ? await embed({image:imageUrl}) : undefined,
          frameNumber,
          parkingZoneId: place?.id,
          parkingZoneLabel: place?.label,
          messages: [],
          createdAt: new Date().toISOString(),
        };

        await updateDatabase((db) => {
          const list = (db.bikes ??= []);
          const duplicate = list.find((existing) => {
            const existingFrame = normalizeFrame(existing.frameNumber);
            if (existingFrame !== normalizedFrame) return false;
            // Full frame numbers (>=8 chars) are globally unique; shorter suffixes (>=4 chars) are unique per owner.
            return normalizedFrame.length >= 8 || existing.ownerId === ownerKey;
          });
          if (duplicate) {
            throw new ApiError(409, "bike_duplicate_frame", "该车架号已登记，请勿重复提交。");
          }
          list.unshift(bike);
        }, {
          afterWriteLocked: (engine) => {
            idempotency.commitInTx(engine, 201, { bike: toOwnerView(bike) });
          },
        });

        return { status: 201, body: { bike: toOwnerView(bike) } };
      },
    );

    return json(
      result.body,
      result.status,
      result.replayed ? { "X-Idempotent-Replay": "true" } : undefined,
    );
  }, { group: "bike_write", sessionLimit: 20, ipLimit: 80 });
}
