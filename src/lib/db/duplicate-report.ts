import { calibratedScore, cosine, hasEmbedding } from "@/lib/ai/embedding";
import type { ParkingViolation } from "@/types/bike";

export function duplicateReason(a: ParkingViolation, b: ParkingViolation) {
  if (a.separateIds?.includes(b.id) || b.separateIds?.includes(a.id) || a.id === b.id || a.status !== "pending" || b.status !== "pending" ||
      !a.campusPlaceId || a.campusPlaceId !== b.campusPlaceId ||
      a.violationType !== b.violationType) return;
  const delta = Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (!(delta <= 10 * 60_000)) return;
  const context = "同地点、同类型，间隔 " + Math.ceil(delta / 60000) + " 分钟";
  if (a.imageUrl && a.imageUrl === b.imageUrl) return context + " · 同一照片";
  if (hasEmbedding(a.photoVector) && hasEmbedding(b.photoVector)) {
    const score = calibratedScore(cosine(a.photoVector!, b.photoVector!), "same");
    return score >= 75 ? context + " · 图片相似度 " + score + "%" : undefined;
  }
  return context + " · 仅按时间地点筛选";
}
