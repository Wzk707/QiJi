import type { PublicItem } from "@/types/api";
import type { ClaimBrief, ClaimRound } from "@/types/claim";
import { aiObject, aiText, requestAiJson } from "./provider";

export function localClaimBrief(evidence: string, item: PublicItem, rounds: ClaimRound[] = []): ClaimBrief {
  const replies = [evidence, ...rounds.flatMap(round => round.reply ? [round.reply] : [])].join("；");
  const publicMatches = [item.title, item.category, ...item.description.split(/[，。；、\n]/u)]
    .map(value => value.trim()).filter(value => value.length >= 2 && replies.includes(value));
  return {
    summary: replies,
    publicMatches: [...new Set(publicMatches)].slice(0, 6),
    suggestions: ["物品内侧或底部有什么不容易从外面看到的特征？", "你最后一次使用它时，记得什么细节？"],
  };
}

export async function summarizeClaim(evidence: string, item: PublicItem, rounds: ClaimRound[]): Promise<ClaimBrief> {
  const fallback = localClaimBrief(evidence, item, rounds);
  const publicText = [item.title, item.category, item.description].join("\n");
  const result = aiObject(await requestAiJson({
    instruction: "你负责整理失物认领材料，不判断归属或通过与否。返回 summary（只整理失主所述）、publicMatches（同时出现在失主描述和公开信息中的原文短语）、suggestions（最多两道开放式追问，不暗示答案，不要求联系方式）。",
    text: JSON.stringify({ publicText, statements: fallback.summary }),
  }));
  if (!result) return fallback;
  const readList = (input: unknown, max: number) => Array.isArray(input)
    ? input.flatMap(value => aiText(value, 120) || []).slice(0, max)
    : [];

  const safeSuggestions = readList(result.suggestions, 2)
    .filter(value => value.length >= 4 && !/联系|手机|微信|电话|QQ|号码/iu.test(value));

  return {
    summary: aiText(result.summary, 1200) || fallback.summary,
    publicMatches: [...new Set([...fallback.publicMatches, ...readList(result.publicMatches, 6)
      .filter(value => value.length >= 2 && publicText.includes(value) && fallback.summary.includes(value))])].slice(0, 6),
    suggestions: safeSuggestions.length ? safeSuggestions : fallback.suggestions,
  };
}
