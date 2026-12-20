import { CAMPUS_LOCATIONS, CAMPUS_PLACES, ITEM_CATEGORIES, type PostType } from "@/types/api";
import { AGENT_FIELDS, type AgentDetails, type AgentDraft } from "@/types/agent";
import { campusDay } from "@/lib/db/item-text";
import type { Clues } from "./discovery";
import { itemColor, itemKind } from "./features";
import { aiObject, aiText, requestAiJson } from "./provider";

const questionsByIntent = {
  lost: {
    item: "你丢的是什么？告诉我物品名称就行。",
    features: "它有没有什么容易认出来的细节，比如挂件、贴纸或划痕？",
    place: "大概在哪儿丢的？说个楼名或你记得的地点就行。",
    time: "大概什么时候丢的？记得哪一天就行。",
  },
  found: {
    item: "你捡到的是什么？告诉我物品名称就行。",
    features: "它有没有什么容易辨认的外观特征，比如颜色、品牌或款式？",
    place: "大概在哪儿捡到的？说个楼名或你记得的地点就行。",
    time: "大概什么时候捡到的？记得哪一天就行。",
  },
} as const;

const foundPhrase = /(?:捡到|拾到|捡了|拾了|拾获|捡起|找失主|找主人|发招领|发布招领|谁丢了)/u;
const lostPhrase = /(?:我丢了|丢了|遗失|弄丢|掉了|找不到|落下了?|寻物)/u;
const start = /就这些|只有这些|开始找|先帮我找|直接找|确认创建|先找吧|开始匹配|查一下|帮我查|有没有人丢|有没有人捡|找失主|找一下/u;
const skip = /^(?:没有|不知道|不清楚|不记得|记不清|忘了|想不起来|跳过|没有了)[。.!！ ]*$/u;
const timePattern = /(?:\d{4}-\d{2}-\d{2}|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]|今天|昨天|前天|昨晚|今早|今晨|上周[一二三四五六日天]?|周[一二三四五六日天])(?:(?:早上|上午|中午|下午|晚上|傍晚)?(?:\d{1,2}|[一二两三四五六七八九十]{1,3})[点时](?:半|\d{1,2}分)?)?/u;

function resolveIntent(message: string, current?: PostType): PostType {
  if (foundPhrase.test(message)) return "found";
  if (!current && lostPhrase.test(message)) return "lost";
  if (current === "found" && /^我(?:刚才|昨天|今天|前天|在.{0,12})?(?:丢了|遗失|弄丢|掉了)/u.test(message)) {
    return "lost";
  }
  return current ?? "lost";
}

function campusLocation(text: string) {
  const landmark = CAMPUS_PLACES.find(place => text.includes(place.label.split("（")[0]));
  return { landmark, location: landmark?.location ?? CAMPUS_LOCATIONS.find(place => place !== "其他" && text.includes(place)) };
}

function localDetails(message: string): AgentDetails {
  const { landmark, location } = campusLocation(message);
  const time = message.match(timePattern)?.[0];
  const objectText = [landmark?.label.split("（")[0], location, time].reduce<string>(
    (text, part) => part ? text.replaceAll(part, " ") : text, message,
  );
  const kind = itemKind(objectText.replaceAll("图书馆", " "));
  const color = itemColor(objectText);
  const rawNamed = objectText.match(/(?:丢了|遗失了?|找不到|落下了?|弄丢了?|捡到了?|拾到了?|捡了|拾了|拾获了?)(?:一?[把个件顶只串本张部条双支块])?([^，。！？；\s]{1,20})/u)?.[1];
  const named = rawNamed?.replace(/(?:帮我|让我|查一下|有没有|看看|找失主).*$/u, "").trim() || undefined;
  return {
    item: kind ? (kind.kind.name === "雨伞" ? "伞" : kind.kind.name) : named,
    features: color || undefined,
    place: landmark?.label ?? location,
    time,
    category: kind?.kind.category,
  };
}

async function modelDetails(message: string, draft: AgentDraft, local: AgentDetails, intent: PostType, image?: string): Promise<AgentDetails> {
  let failure = false;
  const result = aiObject(await requestAiJson({
    instruction: [
      intent === "found"
        ? "你是莆田学院失物招领助手，用户捡到了物品想找失主。从最新一句提取用户实际提供的物品信息，结合当前追问理解短回答。"
        : "你是莆田学院失物助手。从最新一句提取用户实际提供的信息，结合当前追问理解短回答。",
      "返回字段 item（物品名，如伞、水杯）、features（颜色和特征）、place（用户原话中的地点）、time（保留昨天等原话）、category。",
      "没有新增信息的字段省略。不要猜测地点、时间、特征或联系方式。用户只说开始找时返回空对象。",
      ...(image ? ["从照片中识别主要物品，另外返回 color（如黑色）和可辨认的 features。地点和时间只从用户文字提取，不从照片推断。看不清或有多个主体时省略物品名。"] : []),
      "category 必须从此列表选一项：" + ITEM_CATEGORIES.join("、"),
    ].join("\n"),
    text: JSON.stringify({ intent, message, previous: draft.details, pending: draft.pending }),
    image,
    onFailure(reason) {
      failure = true;
      console.warn("[agent] 智谱抽取失败，使用固定追问", reason);
    },
  }));
  const extracted: AgentDetails = {
    item: aiText(result?.item, 90) || undefined,
    features: aiText(result?.features, 180) || undefined,
    color: image ? aiText(result?.color, 30) || undefined : undefined,
    place: aiText(result?.place, 120) || undefined,
    time: aiText(result?.time, 80) || undefined,
    category: ITEM_CATEGORIES.find(category => category === result?.category),
  };
  if (!failure && !Object.values(extracted).some(Boolean)) {
    console.warn("[agent] 智谱未抽取到有效字段，使用固定追问");
  }
  // Campus labels and relative time come from the user's words whenever recognized.
  const feature = extracted.features && /^[黑白红蓝绿灰黄紫粉橙银]$/u.test(extracted.features)
    ? extracted.features + "色" : extracted.features ?? local.features;
  const color = extracted.color && /^[黑白红蓝绿灰黄紫粉橙银]$/u.test(extracted.color)
    ? extracted.color + "色" : extracted.color;
  return {
    item: local.item === "伞" ? local.item : extracted.item ?? local.item,
    features: color && !feature?.includes(color) ? [color, feature].filter(Boolean).join("、") : feature,
    color,
    place: local.place ?? (message ? extracted.place : undefined),
    time: local.time ?? (message ? extracted.time : undefined),
    category: local.category ?? extracted.category,
  };
}

export async function advanceDialogue(draft: AgentDraft, message: string, image?: string) {
  const intent = resolveIntent(message, draft.intent);
  const questions = questionsByIntent[intent];
  const startNow = start.test(message);
  const isOnlyCommand = startNow && !message.replace(/就这些|只有这些|开始找|先帮我找|直接找|确认创建|先找吧|开始匹配|查一下|帮我查|有没有人丢失?了?|有没有人捡到?了?|找失主|找一下|[吧了请就给我让看，。！？、\s]/gu, "");
  const skipped = skip.test(message);
  const details = { ...draft.details };
  if (image || (!isOnlyCommand && !skipped)) {
    const description = isOnlyCommand || skipped ? "" : message;
    const local = localDetails(description);
    const extracted = await modelDetails(description, draft, local, intent, image);
    if (draft.pending === "features" && description && !startNow) {
      extracted.features = image && extracted.features
        ? (description + "、" + extracted.features).slice(0, 220) : description.slice(0, 150);
    }
    if (draft.pending === "item" && !extracted.item) extracted.item = description.slice(0, 90);
    if (!image && draft.pending === "place" && !extracted.place) extracted.place = description.slice(0, 120);
    if (!image && draft.pending === "time" && !extracted.time) extracted.time = description.slice(0, 80);
    for (const field of AGENT_FIELDS) {
      const value = extracted[field];
      if (!value) continue;
      if (field === "item" && draft.pending && draft.pending !== "item" && details.item) continue;
      const previous = details[field];
      if (field === "features" && previous && previous.includes(value)) continue;
      details[field] = field === "features" && previous && !value.includes(previous)
        ? (previous + "、" + value).slice(0, 220) : value;
    }
    details.category = itemKind(details.item ?? "")?.kind.category ?? draft.details.category ?? extracted.category;
    if (extracted.color) details.color = extracted.color;
  }

  const nextField = AGENT_FIELDS.find(field =>
    !draft.asked.includes(field) && (!details[field] || field === "features"));
  if (details.item && (startNow || !nextField)) {
    return { draft: { intent, details, asked: draft.asked }, ready: true, reply: "" };
  }
  const pending = !details.item && (startNow || !nextField) ? "item" : nextField ?? "item";
  return { draft: { intent, details, asked: [...new Set([...draft.asked, pending])], pending }, ready: false, reply: questions[pending] };
}

export function agentClues(details: AgentDetails): Clues {
  const { landmark, location } = campusLocation(details.place ?? "");
  const time = details.time ?? "";
  const relativeDay = /前天/u.test(time) ? 2 : /昨天|昨晚/u.test(time) ? 1 : /今天|今早|今晨/u.test(time) ? 0 : undefined;
  const iso = time.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
  const monthDay = time.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/u);
  const today = campusDay(Date.now());
  const date = monthDay && [monthDay[1] ?? today.slice(0, 4), monthDay[2].padStart(2, "0"), monthDay[3].padStart(2, "0")].join("-");
  const day = iso ?? date ?? (relativeDay === undefined ? undefined : campusDay(Date.now() - relativeDay * 86_400_000));
  return {
    text: [details.item, details.features, details.place, details.time].filter(Boolean).join("，"),
    category: details.category, location, place: landmark?.id, day: day || undefined,
  };
}
