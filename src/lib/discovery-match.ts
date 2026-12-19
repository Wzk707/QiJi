import type { AnalyzeImageResult, CampusPlaceId, CampusLocation, PublicItem } from "@/types/api";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES } from "@/types/api";
import { itemColor, itemKind } from "@/lib/ai/features";
import { campusDay, normalizeText, searchTerms } from "@/lib/db/item-text";

export interface Clues {
  text: string;
  location?: CampusLocation;
  place?: CampusPlaceId;
  day?: string;
  image?: string;
}

export interface DiscoveryMatch {
  item: PublicItem;
  score: number;
  semantic: number;
  location?: number;
  time?: number;
  reason: string;
}

export function searchClues(text: string, analysis: AnalyzeImageResult, image?: string): Clues {
  const landmark = CAMPUS_PLACES.find(p => text.includes(p.label) || text.includes(p.label.split("（")[0]));
  const location = landmark?.location ?? CAMPUS_LOCATIONS.find(label => text.includes(label));
  const daysAgo = text.includes("前天") ? 2 : text.includes("昨天") ? 1 : text.includes("今天") ? 0 : undefined;
  const date = text.match(/\b(\d{4}-\d{2}-\d{2})\b/u)?.[1];
  const day = date || (daysAgo === undefined ? undefined : campusDay(Date.now() - daysAgo * 86_400_000));
  const title = ["待补充名称的物品", "待辨认物品"].includes(analysis.title) ? "" : analysis.title;
  return { text: [title, ...analysis.tags, analysis.color, text].join(" "), location, place: landmark?.id, day, image };
}

export function postedClues(item: PublicItem): Clues {
  return { text: [item.title, ...item.tags, item.color, item.description].join(" "), location: item.location,
    place: item.campusPlaceId, day: campusDay(item.occurredAt), image: item.imageUrl };
}

// Small RGB samples allow a local comparison when both posts have photos.
async function samplePhoto(url?: string) {
  if (!url || !(url.startsWith("data:image/") || /^\/(?![\\/])/.test(url))) return;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 12;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 12, 12);
    return ctx.getImageData(0, 0, 12, 12).data;
  } catch { return; }
}

function visualScore(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let distance = 0;
  for (let i = 0; i < a.length; i++) if (i % 4 !== 3) distance += Math.abs(a[i] - b[i]);
  return Math.max(0, Math.round(100 - distance / (a.length * 0.75) * 1.1));
}

export async function rankCandidates(clues: Clues, candidates: PublicItem[], recalled: ReadonlyMap<string, string> = new Map()) {
  const kind = itemKind(clues.text)?.kind.name;
  const color = itemColor(clues.text);
  const terms = searchTerms(clues.text).filter(w => w.length >= 2 && !itemColor(w) && !clues.location?.includes(w) && !["色的", "物品", "东西", "附近"].includes(w));
  const sample = await samplePhoto(clues.image);
  const results: DiscoveryMatch[] = [];
  for (const item of candidates) {
    const title = [item.title, ...item.tags].join(" ");
    const text = normalizeText(title + item.description);
    const candidateKind = itemKind(title)?.kind.name;
    const sameKind = Boolean(kind && candidateKind === kind);
    const hits = terms.filter(term => text.includes(normalizeText(term)));
    const modelReason = recalled.get(item.id);
    const candidatePhoto = sample && await samplePhoto(item.imageUrl);
    const visual = sample && candidatePhoto ? visualScore(sample, candidatePhoto) : 0;
    if (!sameKind && !hits.length && !modelReason && visual < 80) continue;
    if (kind && candidateKind && !sameKind && !modelReason && visual < 90) continue;
    const candidateColor = itemColor(title + item.color);
    const colorPoints = color && candidateColor ? (color === candidateColor ? 12 : -20) : 0;
    const wordPoints = hits.length / Math.max(1, terms.length);
    const semantic = Math.min(100, Math.max(visual, Math.round((sameKind ? 71 : modelReason ? 60 : 42) + 25 * wordPoints + colorPoints)));
    if (semantic < 53) continue;
    const location = clues.location === undefined ? undefined : clues.place && item.campusPlaceId
      ? (clues.place === item.campusPlaceId ? 100 : clues.location === item.location ? 60 : 0)
      : clues.location === item.location ? 90 : 0;
    const gap = clues.day ? Math.abs(Date.parse(clues.day) - Date.parse(campusDay(item.occurredAt))) / 86_400_000 : NaN;
    const time = Number.isFinite(gap) ? Math.max(0, 100 - Math.round(gap * 12)) : undefined;
    const totalWeight = 65 + (location === undefined ? 0 : 22) + (time === undefined ? 0 : 13);
    const score = Math.round((semantic * 65 + (location ?? 0) * 22 + (time ?? 0) * 13) / totalWeight);
    const reason = modelReason || (visual >= 80 ? "两张照片的色彩与构图接近。" : sameKind ? "物品类型吻合：" + kind + "。" : "描述中都有「" + hits.slice(0, 2).join("、") + "」。");
    results.push({ item, semantic, location, time, score, reason });
  }
  return results.sort((a,b) => b.score - a.score || b.item.createdAt.localeCompare(a.item.createdAt)).slice(0,5);
}
