import { verificationDetails } from "@/lib/db/verification";
import type { VerifyGenerateResult } from "@/types/api";
import { aiObject, requestAiJson } from "./provider";

function questionVariants(detail: string, index: number): string[] {
  const question = index === 0 ? "请描述" : "请再描述";
  const location = /夹层|内侧|外侧|里面|外面|里侧|底部|顶部|左侧|右侧|上面|下面|旁边|表面/u.test(detail);
  const locationPrompt = location ? "也请写出它所在的部位。" : "";
  if (/贴纸|刺绣|刻字|字母|标记|图案|圆点|横线/u.test(detail)) {
    return [
      `${question}物品上一处未公开的标记或图案，尽量写清它的样式和颜色。${locationPrompt}`,
      `物品上有什么独特的标记？请写出${index ? "另一个" : "一个"}标记的样式和颜色。${locationPrompt}`,
    ];
  }
  if (/夹层|内侧|里面|内衬/u.test(detail)) {
    return [
      `${question}物品内部或夹层里的一处特征。${locationPrompt}`,
      `打开物品后，有什么不容易从外面看到的细节？${locationPrompt}`,
    ];
  }
  if (/划痕|磨损|缺口/u.test(detail)) {
    return [`${question}物品上可以辨认的一处使用痕迹。${locationPrompt}`, `物品上有什么特别的磨损细节？${locationPrompt}`];
  }
  if (/挂件|钥匙圈|挂绳/u.test(detail)) {
    return [`${question}物品随附的小配件有什么特点。${locationPrompt}`, `物品上带了什么能帮助辨认的小配件？${locationPrompt}`];
  }
  return [
    `${question}物品上一处未公开的独特细节。${locationPrompt}`,
    `请写出${index ? "另一处" : "一处"}能帮助拾主辨认物品的细节。${locationPrompt}`,
  ];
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

export async function verificationFeedback(passed: boolean, complete: boolean, publicOnly: boolean) {
  if (publicOnly && !passed) {
    return {
      feedback: "这些信息已经在帖子里公开了。请补充未公开的标记、样式或所在部位，也可以申请拾主复核。",
      usedMock: true,
    };
  }
  const feedback = passed
    ? ["核验通过。请提交认领申请，等待拾主确认交接。", "物品特征核验通过，可以提交认领申请。"]
    : complete
      ? [
          "这次核验未通过。可以换种说法，补充标记的位置或样式。记不清时，可以申请拾主复核。",
          "可以把记得的细节写得具体些再试。如果仍不确定，可以把其他线索交给拾主复核。",
        ]
      : ["请按题目顺序答完所有核验题。记不清时，可以申请拾主复核。", "请补齐核验题的回答，或申请拾主复核。"];
  const result = aiObject(await requestAiJson({
    instruction: "为校园失物核验选择一条清楚且友好的反馈。返回 index 字段，只能是 0 或 1。",
    text: JSON.stringify({ passed, complete, feedback }),
  }));
  const index = result?.index;
  return index === 0 || index === 1
    ? { feedback: feedback[index], usedMock: false }
    : { feedback: feedback[0], usedMock: true };
}
