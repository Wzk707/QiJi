import { normalizeText } from "./item-text";

export function verificationDetails(secretHint: string): string[][] {
  return secretHint.split(/[；;\n]+/u)
    .map((part) => part.split("|").map((answer) => answer.trim()).filter((answer) => normalizeText(answer).length > 0))
    .filter((answers) => answers.length > 0);
}

function simplifyAnswer(value: string): string {
  return normalizeText(value)
    .replace(/^(?:我记得|我印象中|应该是|我看到|答案是)+/u, "")
    .replace(/(?:上面|下面|底部|里面|外面|内侧|外侧|处)?(?:贴了|贴着|印着|写着|刻着|有一个|有一只|有一张|有个|有)/gu, "")
    .replace(/[的了吧呢]+$/u, "")
    .replace(/的(?=贴纸|挂件|图案|标记|字母|刺绣)/gu, "");
}

export function answersMatch(secretHint: string | undefined, answers: string[]): boolean {
  if (!secretHint) return false;
  const details = verificationDetails(secretHint);
  return details.length > 0 && details.length === answers.length && details.every((aliases, index) => {
    const submitted = answers[index];
    if (/^(?:不是|没有|并非|不确定|不知道)|(?:或者|还是|也可能)/u.test(submitted)) return false;
    const answer = simplifyAnswer(submitted);
    return answer.length > 0 && aliases.some((alias) => simplifyAnswer(alias) === answer);
  });
}
