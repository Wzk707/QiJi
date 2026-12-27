import sharp from "sharp";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import type { PublicBikeProfile } from "@/types/bike";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

// Public QR code landing page API: NEVER return frameNumber, ownerId, contact info, or private messages.
export function GET(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { bikes = [] } = await readDatabase();
    const bike = bikes.find((entry) => entry.id === id);
    if (!bike) throw new ApiError(404, "bike_not_found", "找不到这辆车的档案信息。");
    if (new URL(request.url).searchParams.get("thumbnail")==="1") {
      const data=bike.imageUrl;
      if(!data?.startsWith("data:image/")) throw new ApiError(404,"no_photo","暂无照片");
      const bytes=Buffer.from(data.slice(data.indexOf(",")+1),"base64");
      const photo=await sharp(bytes,{limitInputPixels:25000000}).rotate().resize(96,96).webp().toBuffer().catch(()=>null);
      if(!photo) throw new ApiError(422,"invalid_photo","照片无法显示");
      return new Response(new Uint8Array(photo),{headers:{"Content-Type":"image/webp","Cache-Control":"private, max-age=300"}});
    }
    const pub: PublicBikeProfile = {
      id: bike.id,
      brand: bike.brand,
      vehicleType: bike.vehicleType,
      color: bike.color,
      imageUrl: bike.imageUrl,
      createdAt: bike.createdAt,
    };
    return json({ bike: pub });
  }, request);
}

export function DELETE(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    const viewer = await actor(request);
    const { id } = await context.params;
    const ownerKey = `${viewer.session}:loser`;
    await updateDatabase((db) => {
      const bikes = db.bikes ?? [];
      const target = bikes.find((entry) => entry.id === id);
      if (!target) throw new ApiError(404, "bike_not_found", "找不到这辆车的档案信息。");
      if (target.ownerId !== ownerKey && viewer.role !== "admin") {
        throw new ApiError(403, "bike_delete_forbidden", "只有车主本人或管理员可以删除该车辆档案。");
      }
      const activeViolation = (db.violations ?? []).find(
        (v) => v.linkedBikeId === id && v.status !== "resolved",
      );
      if (activeViolation) {
        throw new ApiError(
          409,
          "bike_has_active_violation",
          "该车辆尚有未结案的违停挪车工单，请先完成挪车响应或由管理员结案后再注销档案。",
        );
      }
      db.bikes = bikes.filter((entry) => entry.id !== id);
    });
    return json({ deleted: true, bikeId: id });
  }, request);
}
