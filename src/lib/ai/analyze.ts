import { ITEM_CATEGORIES, type AnalyzeImageResult } from "@/types/api";
import { VIOLATION_TYPES, type ViolationAnalysisResult, type ViolationType } from "@/types/bike";
import { itemColor, itemKind } from "./features";
import { aiObject, aiText, requestAiJson } from "./provider";

const commonFeatures = [
  "捷安特", "美利达", "喜德盛", "永久", "凤凰", "迪卡侬", "雅迪", "爱玛", "台铃", "小牛", "九号", "绿源", "小米",
  "山地车", "公路车", "折叠", "车篮", "后座", "手机支架", "U型锁", "链条锁", "密码锁", "碟刹锁",
  "贴纸", "尾灯", "挡泥板", "碟刹", "头盔", "雨披",
];

function localAnalysis(description: string): AnalyzeImageResult {
  const known = itemKind(description);
  const color = itemColor(description);
  const features = commonFeatures.filter((feature) => description.includes(feature));
  const name = known?.alias && known.alias.length > 1
    ? known.alias
    : known?.kind.name;
  return {
    title: name ? color + name : description ? "待补充名称的车辆" : "待辨认车辆",
    category: known?.kind.category ?? "山地车",
    color,
    tags: [...new Set([color, name ?? "", ...features].filter(Boolean))].slice(0, 8),
    suggestedSecretHint: known?.kind.hint ?? "建议记录车架号后四位、隐藏改装细节或购买凭证特征，避免在公开描述中暴露。",
    usedMock: true,
  };
}

export async function analyze(description: string, image?: string): Promise<AnalyzeImageResult> {
  const response = aiObject(await requestAiJson({
    instruction: [
      "你为校园自行车管理平台填写车辆信息表单。识别车辆并按以下 JSON 结构返回。",
      '{"title":"车辆名称","category":"车辆类型","color":"颜色","tags":["可见特征"],"suggestedSecretHint":"核验线索填写建议"}',
      `title 用简短中文描述具体车辆（含品牌/车型更好）。category 必须从这些值中选择：${ITEM_CATEGORIES.join("、")}。`,
      "不明确的颜色填空字符串。tags 为 0–8 个简短可见特征（如车篮、锁具、贴纸、改装件）。suggestedSecretHint 提示上报人补充车架号后四位或隐藏改装细节。",
      "请勿捏造不可见细节或输出完整车架号、姓名、联系方式等个人信息。",
    ].join(" "),
    text: image
      ? `请看图识别主要车辆，把车辆名称、车辆类型和颜色填到 JSON 表单。用户描述：${JSON.stringify(description)}`
      : `请根据用户描述填写 JSON 表单。用户描述：${JSON.stringify(description)}`,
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

function localViolationAnalysis(description: string): ViolationAnalysisResult {
  const text = description.trim();
  let violationType: ViolationType = "未入线";
  if (/消防|消火栓|黄线|应急/u.test(text)) violationType = "占消防位";
  else if (/堵|通道|门口|斜坡|台阶|挡路|出入口/u.test(text)) violationType = "堵通道";
  else if (/生锈|落灰|僵尸|长期|干瘪|很久|多日|无人/u.test(text)) violationType = "长期占位";
  const color = itemColor(text);
  const known = itemKind(text);
  const autoDesc = text || `${color}${known?.kind.name ?? "自行车"}存在${violationType}情况，建议尽快整理或通知车主挪车。`;
  return { violationType, description: autoDesc.slice(0, 260), usedMock: true };
}

export async function analyzeViolation(description: string, image?: string): Promise<ViolationAnalysisResult> {
  const response = aiObject(await requestAiJson({
    instruction: [
      "你是校园自行车停放治理助手。请观察照片和描述，返回简短规范的违停工单 JSON。",
      '{"violationType":"违规类型","description":"不超过80字的客观中文情况说明"}',
      `violationType 必须从以下四项中选择其一：${VIOLATION_TYPES.join("、")}。`,
      "description 客观描述自行车数量、大致颜色/车型和乱停现象（如横停堵路、超出白线、长期积灰生锈），不要捏造个人隐私信息。",
    ].join(" "),
    text: image
      ? `请识别照片里的自行车违规停放情况并生成简短工单说明。补充描述：${JSON.stringify(description)}`
      : `请根据描述分类并整理违停说明：${JSON.stringify(description)}`,
    image,
  }));
  if (response) {
    const violationType = VIOLATION_TYPES.find((v) => v === response.violationType);
    const desc = aiText(response.description, 260);
    if (violationType && desc) {
      return { violationType, description: desc, usedMock: false };
    }
  }
  return localViolationAnalysis(description);
}
