import { describe, expect, it } from "vitest";
import { governanceReport } from "@/lib/governance-report";
import type { PublicViolation } from "@/types/bike";

const now = Date.parse("2026-12-27T12:00:00+08:00");

function violation(overrides: Partial<PublicViolation> & Pick<PublicViolation, "id" | "createdAt">): PublicViolation {
  return {
    locationLabel: "弘文楼",
    violationType: "堵通道",
    status: "pending",
    ...overrides,
  };
}

const tickets: PublicViolation[] = [
  violation({ id: "v-pending", createdAt: "2026-12-27T10:00:00+08:00", linkedBikeId: "bike-1", campusPlaceId: "hongwen" }),
  violation({ id: "v-notified", createdAt: "2026-12-27T11:00:00+08:00", status: "notified", linkedBikeId: "bike-1", campusPlaceId: "hongwen" }),
  violation({ id: "v-resolved", createdAt: "2026-12-27T08:00:00+08:00", status: "resolved", campusPlaceId: "library", resolvedAt: "2026-12-27T09:00:00+08:00" }),
  violation({ id: "v-overdue", createdAt: "2026-12-25T08:00:00+08:00", linkedBikeId: "bike-2", campusPlaceId: "engineering", locationLabel: "西1楼" }),
  violation({ id: "v-last-month", createdAt: "2026-11-20T08:00:00+08:00", campusPlaceId: "engineering", locationLabel: "西1楼" }),
];

describe("governanceReport", () => {
  it("按当前月份统计新增、结案与结案率", () => {
    const report = governanceReport(tickets, now);

    expect(report.title).toBe("2026-12");
    expect(report.total).toBe(4);
    expect(report.closed).toBe(1);
    expect(report.summary).toBe("2026-12 新增 4 单，其中已结 1 单，结案率 25%；重复关联车辆 1 辆。");
  });

  it("未结工单按创建时间排序，并识别超过 24 小时的逾期工单", () => {
    const report = governanceReport(tickets, now);

    expect(report.open.map((ticket) => ticket.id)).toEqual(["v-last-month", "v-overdue", "v-pending", "v-notified"]);
    expect(report.overdue.map((ticket) => ticket.id)).toEqual(["v-last-month", "v-overdue"]);
  });

  it("按关联车辆聚合重复违停，并按地点统计治理热点", () => {
    const report = governanceReport(tickets, now);

    expect(report.repeated).toHaveLength(1);
    expect(report.repeated[0].map((ticket) => ticket.id)).toEqual(["v-pending", "v-notified"]);
    expect(report.places[0]).toHaveLength(2);
    expect(report.places[1]).toHaveLength(1);
  });

  it("支持切换上月统计且空数据时结案率显示占位符", () => {
    const previous = governanceReport(tickets, now, true);
    expect(previous.title).toBe("2026-11");
    expect(previous.total).toBe(1);
    expect(previous.closed).toBe(0);

    const empty = governanceReport([], now);
    expect(empty.total).toBe(0);
    expect(empty.summary).toContain("结案率 —");
  });
});
