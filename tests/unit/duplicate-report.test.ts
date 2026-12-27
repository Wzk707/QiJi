import { describe, expect, it } from "vitest";
import { duplicateReason } from "@/lib/db/duplicate-report";
import type { ParkingViolation } from "@/types/bike";

function ticket(overrides: Partial<ParkingViolation> & Pick<ParkingViolation, "id" | "createdAt">): ParkingViolation {
  return {
    reporterId: "reporter-1",
    campusPlaceId: "hongwen",
    locationLabel: "弘文楼",
    violationType: "堵通道",
    status: "pending",
    ...overrides,
  };
}

describe("duplicateReason", () => {
  it("同地点、同类型且 10 分钟内的待处理工单判定为疑似重复", () => {
    const first = ticket({ id: "v1", createdAt: "2026-12-27T10:00:00+08:00" });
    const second = ticket({ id: "v2", createdAt: "2026-12-27T10:05:00+08:00" });

    expect(duplicateReason(first, second)).toBe("同地点、同类型，间隔 5 分钟 · 仅按时间地点筛选");
  });

  it("相同现场照片时在原因中明确提示", () => {
    const first = ticket({ id: "v1", createdAt: "2026-12-27T10:00:00+08:00", imageUrl: "https://example.com/a.jpg" });
    const second = ticket({ id: "v2", createdAt: "2026-12-27T10:02:00+08:00", imageUrl: "https://example.com/a.jpg" });

    expect(duplicateReason(first, second)).toBe("同地点、同类型，间隔 2 分钟 · 同一照片");
  });

  it("时间、地点、类型、状态不符或已标记分别处理时不判定重复", () => {
    const base = ticket({ id: "v1", createdAt: "2026-12-27T10:00:00+08:00" });

    expect(duplicateReason(base, ticket({ id: "v2", createdAt: "2026-12-27T10:11:00+08:00" }))).toBeUndefined();
    expect(duplicateReason(base, ticket({ id: "v2", createdAt: "2026-12-27T10:01:00+08:00", campusPlaceId: "library" }))).toBeUndefined();
    expect(duplicateReason(base, ticket({ id: "v2", createdAt: "2026-12-27T10:01:00+08:00", violationType: "未入线" }))).toBeUndefined();
    expect(duplicateReason(base, ticket({ id: "v2", createdAt: "2026-12-27T10:01:00+08:00", status: "resolved" }))).toBeUndefined();
    expect(duplicateReason(base, ticket({ id: "v2", createdAt: "2026-12-27T10:01:00+08:00", separateIds: ["v1"] }))).toBeUndefined();
    expect(duplicateReason(base, base)).toBeUndefined();
  });
});
