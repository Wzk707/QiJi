import { readDatabase, updateDatabase } from "@/lib/db/store";
import { PARKING_ZONES } from "@/lib/parking-zones";
import { campusPlace, type CampusPlaceId } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { rateLimited } from "../../_rate-limit";
import { actor } from "../../_session";
import { readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const { id } = await params;
    const body = await readObject(request);
    const toZoneId = requiredString(body.toZoneId, "归还停放点", 64) as CampusPlaceId;
    const validZone = PARKING_ZONES.find((z) => z.campusPlaceId === toZoneId);
    const place = campusPlace(toZoneId);
    if (!validZone && !place) {
      throw new ApiError(400, "invalid_parking_zone", "请选择校内规范停放点归还车辆。");
    }

    const updated = await updateDatabase((database) => {
      const records = database.borrowRecords ?? [];
      const record = records.find((r) => r.id === id);
      if (!record) throw new ApiError(404, "borrow_not_found", "未找到这条借用记录。");
      if (record.borrowerId !== viewer.id && viewer.role !== "admin") {
        throw new ApiError(403, "borrow_forbidden", "只能归还本人借用的车辆。");
      }
      if (record.status === "returned") return record;
      const now = new Date().toISOString();
      const targetLabel = place?.label ?? validZone!.name;
      record.status = "returned";
      record.toZoneId = toZoneId;
      record.toZoneLabel = targetLabel;
      record.returnedAt = now;

      const bike = (database.sharedBikes ?? []).find((b) => b.id === record.bikeId);
      if (bike) {
        bike.status = "available";
        bike.parkingZoneId = toZoneId;
        bike.parkingZoneLabel = targetLabel;
        bike.currentBorrowerId = undefined;
        bike.borrowedAt = undefined;
      }
      return record;
    });

    return json({ record: updated });
  }, { group: "borrow", sessionLimit: 30, ipLimit: 120 });
}

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const viewer = await actor(request);
    const { id } = await params;
    const database = await readDatabase();
    const record = (database.borrowRecords ?? []).find((r) => r.id === id);
    if (!record) throw new ApiError(404, "borrow_not_found", "未找到这条借用记录。");
    if (record.borrowerId !== viewer.id && viewer.role !== "admin") {
      throw new ApiError(403, "borrow_forbidden", "无权查看这条借用记录。");
    }
    return json({ record });
  });
}
