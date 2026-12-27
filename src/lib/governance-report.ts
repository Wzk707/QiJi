import type { PublicViolation } from "@/types/bike";
import { campusPlace } from "@/types/api";

const day = 86400000;
export function governanceReport(tickets: PublicViolation[], now: number, previous = false) {
  const date = new Date(now + 8 * 3600000);
  const year = date.getUTCFullYear(), month = date.getUTCMonth() - Number(previous);
  const start = Date.UTC(year, month, 1, -8);
  const end = Math.min(now + 1, Date.UTC(year, month + 1, 1, -8));
  const inPeriod = (value?: string) => !!value && Date.parse(value) >= start && Date.parse(value) < end;
  const created = tickets.filter(v => inPeriod(v.createdAt));
  const closed = created.filter(v => v.status === "resolved").length;
  const open = tickets.filter(v => v.status !== "resolved")
    .sort((a,b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const overdue = open.filter(v => now - Date.parse(v.createdAt) >= day);
  function rank(key: (v: PublicViolation) => string | undefined) {
    const groups = new Map<string, PublicViolation[]>();
    for (const v of created) {
      const id = key(v);
      if (!id) continue;
      const group = groups.get(id) ?? [];
      group.push(v);
      groups.set(id, group);
    }
    return [...groups.values()].sort((a,b) => b.length - a.length);
  }
  const repeated = rank(v => v.linkedBikeId).filter(g => g.length > 1);
  const places = rank(v => v.campusPlaceId || v.locationLabel);
  const label = (v: PublicViolation) => campusPlace(v.campusPlaceId)?.label ?? v.locationLabel;
  const title = new Date(start + 8 * 3600000).toISOString().slice(0,7);
  const summary = title + " 新增 " + created.length + " 单，其中已结 " + closed + " 单，结案率 " +
    (created.length ? Math.round(closed * 100 / created.length) + "%" : "—") +
    "；重复关联车辆 " + repeated.length + " 辆。";
  return { title, total:created.length, closed, open, overdue, repeated, places, label, summary, inPeriod };
}
