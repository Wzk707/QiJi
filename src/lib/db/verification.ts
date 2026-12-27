import { formatItemLocation, type PublicItem, type StoredItem } from "@/types/api";
import { normalizeText, textTokens } from "./item-text";

const pureUncertain = /^(?:不确定|不知道|不记得|记不清|完全记不清了?|不清楚|忘了|想不起来|没印象|没有|无|不清楚啊?)[。.!！啊呀吧呢 ]*$/u;
const negativeOrRefusal = /(?:^|[，,；; ])(?:不是|不在|并非|不知道|不记得|记不清|完全记不清)/u;
const genericClue = /^(?:东西|物品|颜色|标记|记号|图案|贴纸|刻字|字母|刺绣|挂件|配件|划痕|磨损|缺口|圆点|横线|特殊细节|一些细节|特征|其他)$/u;
const plainColor = /^(?:颜色是|颜色为|通体|整体)?(?:(?:深|浅|亮|暗)?[红橙黄绿蓝紫黑白灰粉棕褐金银青]|米白|奶白|乳白|象牙白|天蓝|宝蓝|藏青|鹅黄|透明)色?$/u;
const publicSentenceWords = new Set(["在", "是", "有", "与", "和", "于", "附近"]);

const cnDigits: Record<string, string> = {
  一: "1", 二: "2", 两: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10",
};

function normalizeNumerals(text: string): string {
  return text
    .replace(/第([一二三四五六七八九十])(排|层|楼|张|个|节|号|台)/gu, (_, d: string, unit: string) => `第${cnDigits[d] ?? d}${unit}`)
    .replace(/([一二两三四五六七八九十])(楼|排|号|点|时)/gu, (_, d: string, unit: string) => `${cnDigits[d] ?? d}${unit}`);
}

export function verificationDetails(secretHint: string): string[][] {
  return secretHint.split(/[；;\n]+/u)
    .map((part) => part.split("|").map((answer) => answer.trim()).filter((answer) => normalizeText(answer).length > 0))
    .filter((answers) => answers.length > 0);
}

export function simplifyAnswer(value: string): string {
  return normalizeNumerals(normalizeText(value))
    .replace(/^(?:我记得|我印象中|我印象里|印象中|印象里|我看到|答案是|大概在?|大约在?|可能[在是]?|好像[在有]?|应该[在是]?|似乎[在有]?)+/u, "")
    .replace(/帽沿|帽舌/gu, "帽檐")
    .replace(/西边/gu, "西侧")
    .replace(/东边/gu, "东侧")
    .replace(/南边/gu, "南侧")
    .replace(/北边/gu, "北侧")
    .replace(/里面|里侧|内面/gu, "内侧")
    .replace(/外面|外表/gu, "外侧")
    .replace(/夹层里/gu, "夹层内侧")
    .replace(/(?:刺绣着|刺绣了|绣着|绣了)(?:一个|一只|一张|一朵|一颗|一枚|个)?(.+)$/u, "$1刺绣")
    .replace(/(?:贴了|贴着|印着|写着|刻着|挂着)(?:一个|一只|一张|一朵|一颗|一枚|个)?/gu, "")
    .replace(/(^|内侧|外侧|内衬|底部|顶部|上面|下面|表面|旁边|夹层|帽檐|封底|圈上)有(?:一个|一只|一张|一朵|一颗|一枚|个)?/gu, "$1")
    .replace(/(色|内侧|外侧|底部|顶部|上面|下面)的/gu, "$1")
    .replace(/的(?=贴纸|图案|图样|刺绣|挂件|划痕|圆点)/gu, "")
    .replace(/(?:图案|图样)(?=刺绣$)/u, "")
    .replace(/(?:左右|前后|大约|大概|约)(?=\d|半|点|时)/gu, "")
    .replace(/[了吧呢啊呀]+$/u, "");
}

function isRejectedUncertainty(value: string): boolean {
  const normalized = normalizeText(value);
  return !normalized || pureUncertain.test(normalized) || negativeOrRefusal.test(value);
}

export function isPublicVerificationAnswer(item: PublicItem, answer: string): boolean {
  const simplified = simplifyAnswer(answer);
  if (!simplified) return false;
  const publicFields = [
    item.title, item.description, item.color, item.category, item.location, formatItemLocation(item), item.occurredAt, ...item.tags,
  ].map(simplifyAnswer);
  if (publicFields.some((field) => field.includes(simplified))) return true;
  const tokens = textTokens(simplified).filter((token) => !publicSentenceWords.has(token));
  return tokens.length > 0 && tokens.every((token) => publicFields.some((field) => field.includes(token)));
}

export function hasPrivateVerification(item: PublicItem, secretHint: string | undefined): boolean {
  if (item.type !== "found" || !secretHint) return false;
  const details = verificationDetails(secretHint);
  return details.length > 0 && details.length <= 3 && details.every((aliases) => aliases.every((alias) => {
    const value = simplifyAnswer(alias);
    return value.length >= 2 && !genericClue.test(value) && !plainColor.test(value) && !isRejectedUncertainty(alias)
      && !isPublicVerificationAnswer(item, alias);
  }));
}

export function privateVerification(record: StoredItem) {
  const { item, secretHint, privatePlace, privateTime } = record;
  const clues = item.type === "found" && secretHint ? verificationDetails(secretHint).filter(aliases =>
    hasPrivateVerification(item, aliases.join("|"))) : [];
  const fields = clues.map(answers => ({ kind: "feature" as const, answers }));
  const seen = new Set<string>();
  return [
    ...fields,
    ...([["place", privatePlace], ["time", privateTime]] as const).flatMap(([kind, value]) =>
      value && !isPublicVerificationAnswer(item, value) ? [{ kind, answers: [value] }] : []),
  ].filter(({ answers }) => {
    const values = answers.map(simplifyAnswer);
    if (values.some(value => seen.has(value))) return false;
    values.forEach(value => seen.add(value));
    return true;
  });
}
