import { formatItemLocation, type PublicItem, type StoredItem } from "@/types/api";
import { normalizeText, textTokens } from "./item-text";

const uncertainAnswer = /不是|没有|不在|并非|不确定|不知道|不记得|记不清|或者|还是|也可能|可能是|也许/u;
const genericClue = /^(?:东西|物品|颜色|标记|记号|图案|贴纸|刻字|字母|刺绣|挂件|配件|划痕|磨损|缺口|圆点|横线|特殊细节|一些细节|特征|其他)$/u;
const plainColor = /^(?:颜色是|颜色为|通体|整体)?(?:(?:深|浅|亮|暗)?[红橙黄绿蓝紫黑白灰粉棕褐金银青]|米白|奶白|乳白|象牙白|天蓝|宝蓝|藏青|鹅黄|透明)色?$/u;
const publicSentenceWords = new Set(["在", "是", "有", "与", "和", "于", "附近"]);

export function verificationDetails(secretHint: string): string[][] {
  return secretHint.split(/[；;\n]+/u)
    .map((part) => part.split("|").map((answer) => answer.trim()).filter((answer) => normalizeText(answer).length > 0))
    .filter((answers) => answers.length > 0);
}

export function simplifyAnswer(value: string): string {
  return normalizeText(value)
    .replace(/^(?:我记得|我印象中|我看到|答案是)+/u, "")
    .replace(/帽沿|帽舌/gu, "帽檐")
    .replace(/里面|里侧|内面/gu, "内侧")
    .replace(/外面|外表/gu, "外侧")
    .replace(/夹层里/gu, "夹层内侧")
    .replace(/(?:刺绣着|刺绣了|绣着|绣了)(?:一个|一只|一张|一朵|一颗|一枚|个)?(.+)$/u, "$1刺绣")
    .replace(/(?:贴了|贴着|印着|写着|刻着|挂着)(?:一个|一只|一张|一朵|一颗|一枚|个)?/gu, "")
    .replace(/(^|内侧|外侧|内衬|底部|顶部|上面|下面|表面|旁边|夹层|帽檐|封底|圈上)有(?:一个|一只|一张|一朵|一颗|一枚|个)?/gu, "$1")
    .replace(/(色|内侧|外侧|底部|顶部|上面|下面)的/gu, "$1")
    .replace(/的(?=贴纸|图案|图样|刺绣|挂件|划痕|圆点)/gu, "")
    .replace(/(?:图案|图样)(?=刺绣$)/u, "")
    .replace(/[了吧呢]+$/u, "");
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
    return value.length >= 2 && !genericClue.test(value) && !plainColor.test(value) && !uncertainAnswer.test(normalizeText(alias))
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

export function clearVerificationAnswer(item: PublicItem, value: string) {
  return !uncertainAnswer.test(normalizeText(value)) && !isPublicVerificationAnswer(item, value);
}

export function answersMatch(secretHint: string | undefined, answers: string[]): boolean {
  if (!secretHint) return false;
  const details = verificationDetails(secretHint);
  return details.length > 0 && details.length === answers.length && details.every((aliases, index) => {
    const submitted = answers[index];
    if (uncertainAnswer.test(normalizeText(submitted))) return false;
    const answer = simplifyAnswer(submitted);
    return answer.length > 0 && aliases.some((alias) => simplifyAnswer(alias) === answer);
  });
}
