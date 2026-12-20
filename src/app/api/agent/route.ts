import { advanceDialogue, buildPublicCampusContext } from "@/lib/ai/agent-dialogue";
import { createAgentTask, getAgentTask, saveAgentPhoto, updateAgentTask } from "@/lib/ai/agent-tasks";
import { readDatabase } from "@/lib/db/store";
import { AGENT_FIELDS, type AgentDraft, type AgentHistoryEntry, type AgentTurnResult } from "@/types/agent";
import { ITEM_CATEGORIES, POST_TYPES } from "@/types/api";
import { ApiError, json } from "../_http";
import { rateLimited } from "../_rate-limit";
import { IMAGE_JSON_LIMIT, choice, imageDataUrl, invalid, optionalString, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

function taskId(value: unknown) {
  const id = requiredString(value, "任务编号", 32);
  if (!/^[0-9a-f]{32}$/.test(id)) invalid("任务编号无效。");
  return id;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || !value || Array.isArray(value)) invalid("请提交有效的对话信息。");
  return value as Record<string, unknown>;
}

function readDraft(value: unknown): AgentDraft {
  const draft = record(value);
  const fields = record(draft.details);
  if (!Array.isArray(draft.asked) || draft.asked.length > 4) invalid("追问记录无效。");
  return {
    intent: draft.intent === undefined ? undefined : choice(draft.intent, POST_TYPES, "任务方向"),
    details: {
      item: optionalString(fields.item, "物品", 90),
      features: optionalString(fields.features, "特征", 220),
      color: optionalString(fields.color, "颜色", 30),
      place: optionalString(fields.place, "地点", 120),
      time: optionalString(fields.time, "时间", 80),
      category: fields.category === undefined ? undefined : choice(fields.category, ITEM_CATEGORIES, "物品分类"),
    },
    asked: draft.asked.map(field => choice(field, AGENT_FIELDS, "追问字段")),
    pending: draft.pending === undefined ? undefined : choice(draft.pending, AGENT_FIELDS, "当前追问"),
  };
}

function readHistory(value: unknown): AgentHistoryEntry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalid("对话历史无效。");
  const entries: AgentHistoryEntry[] = [];
  for (const item of value.slice(-12)) {
    if (typeof item !== "object" || !item || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    if (entry.role !== "user" && entry.role !== "assistant") continue;
    if (typeof entry.text !== "string" || !entry.text.trim()) continue;
    entries.push({ role: entry.role, text: entry.text.trim().slice(0, 400) });
  }
  return entries;
}

export function POST(request: Request) {
  return rateLimited(request, async () => {
    const input = await readObject(request, IMAGE_JSON_LIMIT);
    const id = taskId(input.id);
    const message = optionalString(input.message, "消息", 500) ?? "";
    const photo = optionalString(input.imageBase64, "图片", IMAGE_JSON_LIMIT);
    if (!message && !photo) invalid("请发送消息或上传照片。");
    const image = photo ? imageDataUrl(photo) : undefined;
    const draft = readDraft(input.draft);
    const history = readHistory(input.history);
    const [existingTask, database] = await Promise.all([getAgentTask(id), readDatabase()]);
    const campus = buildPublicCampusContext(database.items.map(entry => entry.item));
    const [turn, photoEmbedding] = await Promise.all([
      advanceDialogue(draft, message, image, history, Boolean(existingTask), campus),
      image ? saveAgentPhoto(id, image) : Promise.resolve(undefined),
    ]);
    if (!turn.ready) {
      return json<AgentTurnResult>({
        draft: turn.draft,
        reply: turn.reply,
        ...(existingTask ? { task: existingTask } : {}),
      });
    }
    const intent = turn.draft.intent ?? "lost";
    const task = existingTask && turn.cluesUpdated
      ? (await updateAgentTask(id, turn.draft.details, intent, photoEmbedding)) ?? existingTask
      : await createAgentTask(id, turn.draft.details, intent);
    const updatedNotice = existingTask && turn.cluesUpdated
      ? (task.initial.length
        ? `已根据新线索重新比对，目前找到 ${task.initial.length} 条可能匹配的记录，持续监控中。`
        : "已更新线索并重新比对，暂时还没有新增匹配，有新动态我会继续提醒你。")
      : undefined;
    const defaultReply = intent === "found"
      ? (task.initial.length
        ? "帮你查到可能匹配的寻物启事了。已开启持续监控，有新寻物发布也会自动提醒；也可以点下方按钮一键发布失物招领。"
        : "暂时还没有匹配的寻物启事。已帮你持续盯着，有新寻物发布会自动提醒；建议点下方按钮一键发布失物招领，方便失主认领。")
      : (task.initial.length
        ? "帮你建好寻物任务了。先看看这几件可能匹配的物品。已帮你持续盯着，有新招领会自动比对。"
        : "帮你建好寻物任务了。暂时没有合适的结果。已帮你持续盯着，有新招领会自动比对。");
    const reply = updatedNotice ?? defaultReply;
    return json<AgentTurnResult>({ draft: { intent, details: task.details, asked: turn.draft.asked }, reply, task });
  });
}

export function GET(request: Request) {
  return rateLimited(request, async () => {
    const id = taskId(new URL(request.url).searchParams.get("task") ?? undefined);
    const task = await getAgentTask(id);
    if (!task) throw new ApiError(404, "agent_task_missing", "没有找到这条寻物任务。");
    return json(task);
  });
}
