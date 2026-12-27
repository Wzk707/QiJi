import { describe, expect, it } from "vitest";
import { computeParkingZoneStats, maskFrameNumber, PARKING_ZONES } from "@/lib/parking-zones";
import type { ParkingViolation } from "@/types/bike";

describe("parking-zones", () => {
  it("为每个停放区返回统计，并且只统计平台真实违停记录", () => {
    const violations: ParkingViolation[] = [
      { id: "v1", reporterId: "r1", campusPlaceId: "library", locationLabel: "李文正图书馆", violationType: "堵通道", status: "pending", createdAt: "2026-12-27T08:00:00+08:00" },
      { id: "v2", reporterId: "r2", campusPlaceId: "library", locationLabel: "李文正图书馆", violationType: "未入线", status: "notified", createdAt: "2026-12-27T08:10:00+08:00" },
      { id: "v3", reporterId: "r3", campusPlaceId: "library", locationLabel: "李文正图书馆", violationType: "堵通道", status: "resolved", createdAt: "2026-12-27T08:20:00+08:00" },
      { id: "v4", reporterId: "r4", campusPlaceId: "hongwen", locationLabel: "弘文楼", violationType: "占消防位", status: "pending", createdAt: "2026-12-27T08:30:00+08:00" },
    ];

    const stats = computeParkingZoneStats([], [], violations);

    expect(stats).toHaveLength(PARKING_ZONES.length);
    const library = stats.find((zone) => zone.campusPlaceId === "library");
    expect(library).toMatchObject({
      totalViolationsCount: 3,
      pendingViolationsCount: 2,
      availableSharedCount: 0,
      openReportsCount: 0,
    });
    const hongwen = stats.find((zone) => zone.campusPlaceId === "hongwen");
    expect(hongwen).toMatchObject({ totalViolationsCount: 1, pendingViolationsCount: 1 });
    const untouched = stats.find((zone) => zone.campusPlaceId === "east-gym");
    expect(untouched).toMatchObject({ totalViolationsCount: 0, pendingViolationsCount: 0 });
  });

  it("保留车架号后四位并遮蔽前面部分", () => {
    expect(maskFrameNumber("GA720PTU20267429")).toBe("********7429");
    expect(maskFrameNumber("12345678")).toBe("****5678");
    expect(maskFrameNumber("1234")).toBe("****");
    expect(maskFrameNumber("  AB12  ")).toBe("****");
  });
});
