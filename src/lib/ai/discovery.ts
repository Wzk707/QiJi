import { publicItem } from "@/lib/db/public-item";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES, formatItemLocation, type CampusLocation, type CampusPlaceId, type DiscoveryMatch, type Item, type ItemCategory, type MatchResult, type PostType, type StoredItem } from "@/types/api";
import { campusDay, normalizeText, searchTerms } from "@/lib/db/item-text";
import { analyze } from "./analyze";
import { calibratedScore, cosine, embed, hasEmbedding, itemEmbeddingText } from "./embedding";
import { itemColor, itemKind } from "./features";

export interface Clues {
  text: string;
  category?: ItemCategory;
  location?: CampusLocation;
  place?: CampusPlaceId;
  day?: string;
  hasImage?: boolean;
}

function itemClues({ item, hasReportedTime }: StoredItem): Clues {
  return {
    text: itemEmbeddingText(item),
    category: item.category,
    location: item.location,
    place: item.campusPlaceId,
    day: hasReportedTime === false ? undefined : campusDay(item.occurredAt),
    hasImage: Boolean(item.imageUrl),
  };
}

const queryLandmarkAliases: Array<[RegExp, CampusPlaceId]> = [
  [/李文正(?:图书馆)?/u, "library"],
  [/弘文楼|中六/u, "hongwen"],
  [/机电楼|中五/u, "engineering"],
  [/渭庄(?:大)?操场|大操场/u, "central-field"],
  [/渭庄食堂|二号食堂/u, "weizhuang-dining"],
  [/林庐宿舍/u, "linlu-dorm"],
  [/东区食堂/u, "east-dining"],
  [/校园服务中心|服务中心/u, "service-center"],
];

function parseQueryDay(text: string): string | undefined {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso) return iso;
  const monthDay = text.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/u);
  const today = campusDay(Date.now());
  if (monthDay) {
    return [monthDay[1] ?? today.slice(0, 4), monthDay[2].padStart(2, "0"), monthDay[3].padStart(2, "0")].join("-");
  }
  const relativeDay = /前天/u.test(text)
    ? 2
    : /昨天|昨晚/u.test(text)
      ? 1
      : /今天|今早|今晨|刚才|刚刚|上午|中午|下午|傍晚|晚上/u.test(text)
        ? 0
        : undefined;
  return relativeDay === undefined ? undefined : campusDay(Date.now() - relativeDay * 86_400_000);
}

async function searchClues(description: string, image?: string): Promise<Clues> {
  const aliasId = queryLandmarkAliases.find(([pattern]) => pattern.test(description))?.[1];
  const landmark = (aliasId && CAMPUS_PLACES.find(place => place.id === aliasId))
    ?? CAMPUS_PLACES.find(place => description.includes(place.label.split("（")[0]));
  const location = landmark?.location ?? CAMPUS_LOCATIONS.find(location => description.includes(location));
  const objectDescription = [landmark?.label.split("（")[0], location].reduce<string>((text, place) =>
    place ? text.replaceAll(place, " ") : text, description).trim();
  const analysis = await analyze(objectDescription, image?.startsWith("data:image/bmp;") ? undefined : image);
  const known = !["待补充名称的物品", "待辨认物品"].includes(analysis.title);
  return {
    text: [objectDescription, known ? analysis.title : "", analysis.color, ...analysis.tags].join(" "),
    category: known ? analysis.category : undefined,
    location,
    place: landmark?.id,
    day: parseQueryDay(description),
    hasImage: Boolean(image),
  };
}

function tagRelevance(clues: Clues, item: Item) {
  const kind = itemKind(clues.text)?.kind.name;
  const color = itemColor(clues.text);
  const candidateText = [item.title, ...item.tags].join(" ");
  const candidateKind = itemKind(candidateText)?.kind.name;
  const candidateColor = itemColor([item.color, candidateText].join(" "));
  const sameKind = Boolean(kind && kind === candidateKind);
  if (kind && candidateKind && !sameKind) return;
  const terms = searchTerms(clues.text).filter(term => term.length >= 2
    && !itemColor(term) && !clues.location?.includes(term) && !["色的", "物品", "东西", "附近"].includes(term));
  const searchable = normalizeText(candidateText + item.description);
  const hits = terms.filter(term => searchable.includes(normalizeText(term)));
  if (!sameKind && !hits.length) return;
  const colorPoints = color && candidateColor ? (color === candidateColor ? 12 : -20) : 0;
  const score = Math.min(100, Math.round((sameKind ? 71 : 42) + 25 * hits.length / Math.max(1, terms.length) + colorPoints));
  if (score < 53) return;
  return { score, reason: sameKind ? "物品类型吻合：" + kind + "。" : "描述或标签包含「" + hits.slice(0, 2).join("、") + "」。" };
}

function buildMatchReason(
  item: Item,
  params: {
    method: "embedding" | "tags";
    vector?: number;
    category?: number;
    location?: number;
    time?: number;
    tagReason?: string;
    kindConflict?: boolean;
  },
): string {
  const parts: string[] = [];
  if (params.method === "embedding" && params.vector !== undefined) {
    if (params.vector >= 85) parts.push(`外观与特征高度吻合（${params.vector}%）`);
    else if (params.vector >= 65) parts.push(`外观与描述较接近（${params.vector}%）`);
    else parts.push(`特征描述有一定关联（${params.vector}%）`);
  } else if (params.tagReason) {
    parts.push(params.tagReason.replace(/[。.]$/u, ""));
  }
  if (params.category === 100) parts.push(`同属「${item.category}」`);
  if (params.location === 100) parts.push(`同在${formatItemLocation(item)}`);
  else if (params.location !== undefined && params.location >= 60) parts.push(`位于相近区域（${item.location}）`);
  if (params.time !== undefined && params.time >= 75) parts.push("发生时间接近");
  if (params.kindConflict) parts.push("物品品类存在差异，请核对实物");
  if (!parts.length) return "部分线索与该记录存在关联，建议点进核对细节。";
  return parts.join("，") + "。";
}

function matchCard(clues: Clues, record: StoredItem, raw?: number, tag?: { score: number; reason: string }): DiscoveryMatch {
  const { item } = record;
  const queryKind = itemKind(clues.text)?.kind.name;
  const candidateKind = itemKind([item.title, ...item.tags].join(" "))?.kind.name;
  const kindConflict = Boolean(queryKind && candidateKind && queryKind !== candidateKind);
  const category = clues.category === undefined ? undefined : (clues.category === item.category ? 100 : 0);
  const location = clues.location === undefined ? undefined : clues.place && item.campusPlaceId
    ? (clues.place === item.campusPlaceId ? 100 : clues.location === item.location ? 60 : 0)
    : (clues.location === item.location ? 90 : 0);
  const gap = clues.day && record.hasReportedTime !== false
    ? Math.abs(Date.parse(clues.day) - Date.parse(campusDay(item.occurredAt))) / 86_400_000 : NaN;
  const time = Number.isFinite(gap) ? Math.max(0, 100 - Math.round(gap * 12)) : undefined;
  const modality = Boolean(clues.hasImage) !== Boolean(item.imageUrl) ? "cross" : "same";
  const rawVector = raw === undefined ? undefined : calibratedScore(raw, modality);
  const vector = rawVector === undefined ? undefined : (kindConflict ? Math.min(rawVector, 52) : rawVector);
  const fields = [[vector ?? tag?.score, 55], [category, 15], [location, 15], [time, 15]] as const;
  const weighted = fields.reduce((sum, [value, weight]) => sum + (value ?? 0) * weight, 0);
  const weights = fields.reduce((sum, [value, weight]) => sum + (value === undefined ? 0 : weight), 0);
  const method = raw === undefined ? "tags" : "embedding";
  const visible = publicItem(record);
  return {
    item: visible,
    score: Math.min(98, Math.round(weighted / weights)),
    method,
    vector,
    tags: raw === undefined ? tag?.score : undefined,
    category,
    location,
    time,
    reason: buildMatchReason(visible, { method, vector, category, location, time, tagReason: item.type === "found" && tag ? "描述与物品记录有关联" : tag?.reason, kindConflict }),
  };
}

const MIN_VISIBLE_SCORE = 52;

function rank(clues: Clues, candidates: StoredItem[], query?: number[]): MatchResult {
  const vectorCandidates = query ? candidates.flatMap(record => hasEmbedding(record.embedding)
    ? [{ record, raw: cosine(query, record.embedding) }] : []) : [];
  vectorCandidates.sort((a, b) => b.raw - a.raw || b.record.item.createdAt.localeCompare(a.record.item.createdAt));
  const recalled = new Set(vectorCandidates.slice(0, 10).map(({ record }) => record.item.id));
  const vectorIds = new Set(vectorCandidates.map(({ record }) => record.item.id));
  const tagCandidates = candidates.flatMap(record => {
    const tag = tagRelevance(clues, record.item);
    if (!tag) return [];
    if (vectorIds.has(record.item.id)) {
      recalled.add(record.item.id);
      return [];
    }
    return [matchCard(clues, record, undefined, tag)];
  }).sort((a, b) => b.score - a.score || b.item.createdAt.localeCompare(a.item.createdAt));
  const byVector = vectorCandidates.filter(({ record }) => recalled.has(record.item.id))
    .map(({ record, raw }) => {
      const queryKind = itemKind(clues.text)?.kind.name;
      const candidateKind = itemKind([record.item.title, ...record.item.tags].join(" "))?.kind.name;
      const kindConflict = Boolean(queryKind && candidateKind && queryKind !== candidateKind);
      return { match: matchCard(clues, record, raw), kindConflict };
    })
    .filter(({ match, kindConflict }) => {
      if (kindConflict) return false;
      if (match.category === 0 && (match.vector ?? 0) < 60) return false;
      // When neither category nor location confirmed a match, require stronger semantic similarity so unrelated queries (e.g. "吉他") return empty cleanly.
      if (!clues.hasImage && match.category !== 100 && (match.location ?? 0) < 60 && (match.vector ?? 0) < 62) return false;
      return match.score >= MIN_VISIBLE_SCORE;
    })
    .map(({ match }) => match);
  // Merge both recall paths without changing the raw cosine order of vector results.
  const matches: DiscoveryMatch[] = [];
  while (matches.length < 5 && (byVector.length || tagCandidates.length)) {
    const vector = byVector[0];
    const tag = tagCandidates[0];
    matches.push((!tag || (vector && vector.score >= tag.score) ? byVector.shift() : tagCandidates.shift())!);
  }
  // Keep recall and Top 5 selection unchanged, then order the displayed cards by their combined score.
  return { matches: matches.sort((a, b) => b.score - a.score), usedMock: !matches.some(match => match.method === "embedding") };
}

const finderSearchPattern = /(?:捡到|拾到|捡了|拾了|拾获|捡起|找失主|找主人|发招领|发布招领|谁丢了)/u;

export function matchRecords(targetType: PostType, clues: Clues, records: StoredItem[], embedding?: number[]) {
  return rank(clues, records.filter(({ item }) => item.type === targetType && item.status !== "resolved" && item.status !== "claimed"), embedding);
}

export function matchFoundRecords(clues: Clues, records: StoredItem[], embedding?: number[]) {
  return matchRecords("found", clues, records, embedding);
}

export async function searchMatches(
  description: string,
  image: string | undefined,
  records: StoredItem[],
  targetType?: PostType,
): Promise<MatchResult> {
  const resolvedTarget: PostType = targetType ?? (finderSearchPattern.test(description) ? "lost" : "found");
  const candidates = records.filter(({ item }) => item.type === resolvedTarget && item.status !== "resolved" && item.status !== "claimed");
  const [clues, query] = await Promise.all([searchClues(description, image), embed({ description, image })]);
  return { ...rank(clues, candidates, query), targetType: resolvedTarget };
}

export async function matchPostedItem(source: StoredItem, records: StoredItem[]) {
  const closed = source.item.status === "resolved" || source.item.status === "claimed";
  const candidates = records.filter(({ item }) => item.type !== source.item.type
    && (item.status === "resolved" || item.status === "claimed") === closed);
  let query = hasEmbedding(source.embedding) ? source.embedding : undefined;
  if (!query && candidates.some(candidate => hasEmbedding(candidate.embedding))) {
    query = await embed({ description: itemEmbeddingText(source.item), image: source.item.imageUrl });
  }
  return rank(itemClues(source), candidates, query);
}

export function recordFoundMatches(record: StoredItem, records: StoredItem[]): Array<{ target: StoredItem; score: number }> {
  const matchedAt = new Date().toISOString();
  const hits: Array<{ target: StoredItem; score: number }> = [];
  if (record.item.type === "found") {
    for (const lost of records) {
      if (lost.item.type !== "lost" || lost.item.status === "resolved" || lost.item.status === "claimed") continue;
      const query = hasEmbedding(lost.embedding) ? lost.embedding : undefined;
      const [match] = rank(itemClues(lost), [record], query).matches;
      if (match && match.score >= 60) {
        if (!lost.firstMatchedAt) {
          lost.firstMatchedAt = matchedAt;
          record.firstMatchedAt ??= matchedAt;
        }
        hits.push({ target: lost, score: match.score });
      }
    }
    return hits;
  }
  const query = hasEmbedding(record.embedding) ? record.embedding : undefined;
  for (const found of records) {
    if (found.item.type !== "found" || found.item.status === "resolved" || found.item.status === "claimed") continue;
    const [match] = rank(itemClues(record), [found], query).matches;
    if (match && match.score >= 60) {
      record.firstMatchedAt ??= matchedAt;
      hits.push({ target: found, score: match.score });
    }
  }
  return hits;
}
