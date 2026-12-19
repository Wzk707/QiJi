const shanghaiDate = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai",
});
const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });

export function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function textTokens(value: string): string[] {
  return [...segmenter.segment(value.normalize("NFKC").toLowerCase())]
    .filter((segment) => segment.isWordLike)
    .map(({ segment }) => segment);
}

export function campusDay(value: number | string): string {
  return shanghaiDate.format(new Date(value));
}

export function searchTerms(query: string): string[] {
  const cleaned = query.replace(
    /能帮我|有没有|我想找|帮我找|帮忙找|想找|找一下|寻找|捡到|遗失|丢失|丢了|落下|掉了|找到|昨天|前天|今天|左右|附近|一个|一把|一副|一件|一套/gu,
    " ",
  );
  return [...new Set(textTokens(cleaned).filter((term) => !["我", "在", "的", "了", "是", "这", "和", "过", "有", "没", "找", "丢", "掉", "落", "捡", "吗", "呢"].includes(term)))];
}
