import { normalizeText, searchTerms } from "@/lib/db/item-text";
import { campusPlace, formatItemLocation, type Item, type MatchResult } from "@/types/api";
import { itemColor, itemKind } from "./features";
import { aiObject, aiText, requestAiJson } from "./provider";

type Match = MatchResult["matches"][number];

interface Profile {
  item: Item;
  kind?: string;
  color: string;
  tags: string[];
  words: string[];
}

function profile(item: Item): Profile {
  const text = `${item.title} ${item.tags.join(" ")}`;
  return {
    item,
    kind: itemKind(text)?.kind.name,
    color: itemColor(`${item.color} ${text}`) || normalizeText(item.color),
    tags: item.tags.map(normalizeText).filter(Boolean),
    words: searchTerms(item.title).filter((word) => word.length >= 2),
  };
}

function weightedMatch(source: Profile, candidate: Profile): Match | undefined {
  const a = source.item;
  const b = candidate.item;
  const sharedTags = source.tags.filter((tag) => candidate.tags.includes(tag));
  const sameKind = Boolean(source.kind && source.kind === candidate.kind);
  const differentKind = Boolean(source.kind && candidate.kind && !sameKind);
  const sameLandmark = a.campusPlaceId && a.campusPlaceId === b.campusPlaceId;
  const sameLocation = a.location === b.location && (!a.campusPlaceId || !b.campusPlaceId || sameLandmark);
  const sameCategory = a.category === b.category;
  const sameColor = Boolean(source.color && source.color === candidate.color);
  const differentColor = Boolean(source.color && candidate.color && !sameColor);
  const commonWords = source.words.filter((word) => candidate.words.includes(word)
    && normalizeText(word) !== normalizeText(source.color));
  const gapHours = Math.abs(Date.parse(a.occurredAt) - Date.parse(b.occurredAt)) / 3_600_000;
  if (differentKind || (!sameKind && !sharedTags.length && !commonWords.length && !(sameCategory && sameLocation))) return;

  const reasons: string[] = [];
  let score = 0;
  if (sameKind) {
    score += 39;
    reasons.push(`均为${source.kind}`);
  }
  if (sameCategory) score += 12;
  if (sameLocation) {
    score += sameLandmark ? 21 : 17;
    reasons.push(`地点均在${sameLandmark ? campusPlace(a.campusPlaceId)?.label ?? a.location : a.location}`);
  }
  if (sameColor) {
    score += 10;
    reasons.push(`颜色均为${a.color || source.color}`);
  } else if (differentColor) {
    score -= 18;
  }
  if (sharedTags.length) {
    score += Math.min(sharedTags.length * 6, 12);
    const shared = a.tags.find((tag) => normalizeText(tag) === sharedTags[0]);
    if (shared) reasons.push(`均标注了「${shared}」`);
  }
  score += Math.min(commonWords.length * 4, 8);
  if (commonWords.length && !sameKind) reasons.push(`名称中均有「${commonWords[0]}」`);
  if (gapHours <= 24) {
    score += 9;
    reasons.push("记录时间相近");
  } else if (gapHours <= 72) {
    score += 4;
  }
  if (score < 38) return;
  return { item: b, score: Math.min(score, 99), reason: `${reasons.slice(0, 3).join("，")}。` };
}

function summary(item: Item) {
  const { id, title, category, location, color, tags, occurredAt, description } = item;
  return { id, title, category, location, campusPlace: formatItemLocation(item), color, tags, occurredAt, description: description.slice(0, 140) };
}

export async function matchItems(source: Item, items: Item[]): Promise<MatchResult> {
  const candidates = items.filter((item) => item.type !== source.type && (
    source.status === "resolved" ? item.status === "resolved" : item.status !== "resolved"
  ));
  const sourceProfile = profile(source);
  const ranked = candidates.map((item) => weightedMatch(sourceProfile, profile(item)))
    .filter((match): match is Match => Boolean(match))
    .sort((a, b) => b.score - a.score || b.item.createdAt.localeCompare(a.item.createdAt));
  const shortlist = new Map(ranked.slice(0, 12).map(({ item }) => [item.id, item]));
  for (const item of candidates) {
    if (shortlist.size >= 12) break;
    if (item.category === source.category || item.location === source.location) shortlist.set(item.id, item);
  }
  if (!shortlist.size) return { matches: [], usedMock: true };

  const parsed = aiObject(await requestAiJson({
    instruction: "判断两条相反方向的校园记录是否可能为同一物品。比较名称、颜色、地点、时间和标签。只选确有相似特征的候选，最多五条。输出 matches 数组，每项只包含候选 id、0–100 的整数 score 和一句简短中文 reason。",
    text: JSON.stringify({ source: summary(source), candidates: [...shortlist.values()].map(summary) }),
  }));
  if (Array.isArray(parsed?.matches) && parsed.matches.length <= 5 && (parsed.matches.length || !ranked.length)) {
    const included = new Set<string>();
    const matches: Match[] = [];
    for (const entry of parsed.matches) {
      const candidate = aiObject(entry);
      const id = candidate?.id;
      const score = candidate?.score;
      const reason = aiText(candidate?.reason, 120);
      const item = typeof id === "string" ? shortlist.get(id) : undefined;
      if (!item || included.has(item.id) || typeof score !== "number" || !Number.isInteger(score)
        || score < 0 || score > 100 || !reason || !/[\p{Script=Han}]/u.test(reason)) {
        return { matches: ranked.slice(0, 5), usedMock: true };
      }
      matches.push({ item, score, reason });
      included.add(item.id);
    }
    return { matches: matches.sort((a, b) => b.score - a.score), usedMock: false };
  }
  return { matches: ranked.slice(0, 5), usedMock: true };
}
