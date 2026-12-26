import { randomUUID } from "node:crypto";
import { readDatabase, updateDatabase } from "@/lib/db/store";
import { seedSharedBikes } from "@/lib/db/seed";
import type { BorrowRecord, SharedBike } from "@/types/bike";
import { ApiError, json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

function safeBike(bike: SharedBike) {
  return {
    id: bike.id,
    code: bike.code,
    label: bike.label,
    vehicleType: bike.vehicleType,
    color: bike.color,
    parkingZoneId: bike.parkingZoneId,
    parkingZoneLabel: bike.parkingZoneLabel,
    status: bike.status,
    borrowedAt: bike.borrowedAt,
  };
}

export function GET(request: Request) {
  return respond(async () => {
    const database = await readDatabase();
    const bikes = database.sharedBikes?.length ? database.sharedBikes : seedSharedBikes();
    let records: BorrowRecord[] = [];
    try {
      const viewer = await actor(request);
      const all = database.borrowRecords ?? [];
      records = viewer.role === "admin"
        ? all
        : all.filter((r) => r.borrowerId === viewer.id);
    } catch {
      records = [];
    }
    return json({
      bikes: bikes.map(safeBike),
      records: records.slice(0, 30),
    });
  });
}

export function POST(request: Request) {
  return rateLimited(request, async () => {
    const viewer = await actor(request);
    const body = await readObject(request);
    const bikeId = requiredString(body.bikeId, "车辆编号", 64);

    const record = await updateDatabase((database) => {
      const bikes = (database.sharedBikes ??= seedSharedBikes());
      const records = (database.borrowRecords ??= []);
      const existingActive = records.find((r) => r.borrowerId === viewer.id && r.status === "active");
      if (existingActive) {
        throw new ApiError(409, "already_borrowed", `你当前已借用 ${existingActive.bikeCode}，请先归还后再借。`);
      }
      const bike = bikes.find((b) => b.id === bikeId);
      if (!bike) throw new ApiError(404, "shared_bike_not_found", "未找到这辆校内公用车辆。");
      if (bike.status !== "available") {
        throw new ApiError(409, "shared_bike_unavailable", "该车辆当前不可借用，请选择其他车辆。");
      }
      const now = new Date().toISOString();
      bike.status = "borrowed";
      bike.currentBorrowerId = viewer.id;
      bike.borrowedAt = now;
      const created: BorrowRecord = {
        id: randomUUID(),
        bikeId: bike.id,
        bikeCode: bike.code,
        bikeLabel: bike.label,
        vehicleType: bike.vehicleType,
        borrowerId: viewer.id,
        fromZoneId: bike.parkingZoneId,
        fromZoneLabel: bike.parkingZoneLabel,
        borrowedAt: now,
        status: "active",
      };
      records.unshift(created);
      return created;
    });

    return json({ record }, 201);
  }, { group: "borrow", sessionLimit: 30, ipLimit: 120 });
}
