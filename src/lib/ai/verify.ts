import { verificationDetails } from "@/lib/db/verification";
import type { VerifyGenerateResult } from "@/types/api";
import { aiObject, requestAiJson } from "./provider";

function questionVariants(detail: string, index: number): string[] {
  const question = index === 0 ? "请描述" : "请再描述";
  if (/贴纸|刺绣|刻字|字母|标记|图案|圆点|横线/u.test(detail)) {
    return [`${question}物品上一个特别的标记或图案。`, `物品上有什么独特的标记？请写出${index ? "另一个" : "一个"}特征。`];
  }
  if (/夹层|内侧|里面|内衬/u.test(detail)) {
    return [`${question}物品内部或夹层里的一处特征。`, "打开物品后，有什么不容易从外面看到的细节？"];
  }
  if (/划痕|磨损|缺口/u.test(detail)) {
    return [`${question}物品上可以辨认的一处使用痕迹。`, "物品上有什么特别的磨损细节？"];
  }
  if (/挂件|钥匙圈|挂绳/u.test(detail)) {
    return [`${question}物品随附的小配件有什么特点。`, "物品上带了什么能帮助辨认的小配件？"];
  }
  return [`${question}物品上一处未公开的独特细节。`, `请写出${index ? "另一处" : "一处"}能帮助拾主辨认物品的细节。`];
}

export async function generateQuestions(secretHint: string): Promise<VerifyGenerateResult> {
  const choices = verificationDetails(secretHint).map(([answer], index) => questionVariants(answer, index));
  const result = aiObject(await requestAiJson({
    instruction: "为校园失物认领选择清楚、友好的核验题。每组从两句题目中选择一个，保持组的原有顺序。返回 indices 数组，数组元素只能是 0 或 1。",
    text: JSON.stringify({ choices }),
  }));
  const selected = result?.indices;
  if (Array.isArray(selected) && selected.length === choices.length
    && selected.every((index) => index === 0 || index === 1)) {
    return { questions: choices.map((variants, index) => variants[selected[index]]), usedMock: false };
  }
  return { questions: choices.map(([question]) => question), usedMock: true };
}

export async function verificationFeedback(passed: boolean, complete: boolean) {
  const feedback = passed
    ? ["核验通过。请提交认领申请，等待拾主确认交接。", "物品特征核验通过，可以提交认领申请。"]
    : complete
      ? ["回答与隐藏特征不符，请回想物品的独特细节后重试。", "核验未通过。可以补充你记得的具体特征后再试。"]
      : ["请按题目顺序答完所有核验题。", "回答数量与题目数量不一致，请补齐后重试。"];
  const result = aiObject(await requestAiJson({
    instruction: "为校园失物核验选择一条清楚且友好的反馈。返回 index 字段，只能是 0 或 1。",
    text: JSON.stringify({ passed, complete, feedback }),
  }));
  const index = result?.index;
  return index === 0 || index === 1
    ? { feedback: feedback[index], usedMock: false }
    : { feedback: feedback[0], usedMock: true };
}
