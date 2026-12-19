import { campusApi } from "./api-client";
import { postedClues, rankCandidates } from "./discovery-match";
import type { PostType, PublicItem } from "@/types/api";

export function eligible(items: PublicItem[], type: PostType) {
  return items.filter(item => item.type !== type && item.status !== "resolved");
}

export async function postedMatches(item: PublicItem, candidates: PublicItem[], signal?: AbortSignal) {
  if (item.status === "resolved") return [];
  const suggested = await campusApi.match(item.id, signal);
  const reasons = new Map(suggested.matches.map(match => [match.item.id, match.reason]));
  return rankCandidates(postedClues(item), candidates, reasons);
}

interface Watch { id: string; type: PostType; seen: string }
const key = "campus:match-watches";
export const matchEvent = "campus:new-matches";

export function fingerprint(items: PublicItem[]) {
  return items.map(i => i.id + "/" + i.updatedAt).sort().join(",");
}

export function readWatches(): Watch[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list.filter(w => w && typeof w.id === "string" && (w.type === "lost" || w.type === "found") && typeof w.seen === "string") : [];
  } catch { return []; }
}
export function rememberWatch(id: string, watch?: Watch) {
  try {
    const watches = readWatches().filter(w => w.id !== id);
    if (watch) watches.push(watch);
    localStorage.setItem(key, JSON.stringify(watches));
  } catch { /* Storage is optional for this demo. */ }
}
