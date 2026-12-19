import { ITEM_CATEGORIES, type AnalyzeImageResult } from "@/types/api";
import { itemColor, itemKind } from "./features";
import { aiObject, aiText, requestAiJson } from "./provider";

const commonFeatures = [
  "自动开合", "折叠", "磨砂", "透明框", "蓝牙", "无线", "充电盒", "保护壳", "挂绳",
  "金属外壳", "不锈钢", "活页", "针织", "涂鸦", "拉链", "贴纸", "格纹", "圆形", "哑光",
];

function localAnalysis(description: string): AnalyzeImageResult {
  const known = itemKind(description);
  const color = itemColor(description);
  const features = commonFeatures.filter((feature) => description.includes(feature));
  const name = known?.alias && known.alias.length > 1
    ? known.alias.replace(/^u盘$/u, "U盘")
    : known?.kind.name;
  return {
    title: name ? color + name : description ? "待补充名称的物品" : "待辨认物品",
    category: known?.kind.category ?? "其他",
    color,
    tags: [...new Set([color, name ?? "", ...features].filter(Boolean))].slice(0, 8),
    suggestedSecretHint: known?.kind.hint ?? "建议记录一处不在公开描述或公开照片里的细节，例如内侧图案或小磨损。",
    usedMock: true,
  };
}

export async function analyze(description: string, image?: string): Promise<AnalyzeImageResult> {
  const response = aiObject(await requestAiJson({
    instruction: `提取校园失物招领表单字段 title、category、color、tags、suggestedSecretHint。category 取值为 ${ITEM_CATEGORIES.join("、")}。tags 是 0–8 个简短特征，color 不明确时为空字符串。隐藏线索只给填写建议，禁止捏造不可见细节，禁止输出卡号、姓名、联系方式等个人信息。`,
    text: JSON.stringify({ description }),
    image,
  }));
  if (response) {
    const title = aiText(response.title, 90);
    const category = ITEM_CATEGORIES.find((value) => value === response.category);
    const color = aiText(response.color, 30);
    const hint = aiText(response.suggestedSecretHint, 180);
    const tags = Array.isArray(response.tags) && response.tags.length <= 8
      ? response.tags.map((tag) => aiText(tag, 30))
      : undefined;
    if (title && category && color !== undefined && hint && tags?.every((tag): tag is string => Boolean(tag))) {
      return { title, category, color, tags: [...new Set(tags)], suggestedSecretHint: hint, usedMock: false };
    }
  }
  return localAnalysis(description);
}
