import { advanceDialogue, buildPublicCampusContext } from "@/lib/ai/agent-dialogue";
import { createAgentTask, getAgentTask, saveAgentPhoto, updateAgentTask } from "@/lib/ai/agent-tasks";
import { publicItem } from "@/lib/db/public-item";
import { readDatabase } from "@/lib/db/store";
import { guardUserInput, redactAgentText, safeAgentField, safeAgentHistory } from "@/lib/ai/agent-safety";
import { AGENT_FIELDS, type AgentDraft, type AgentTurnResult } from "@/types/agent";
import { ITEM_CATEGORIES, POST_TYPES } from "@/types/api";
import { ApiError, json } from "../_http";
import { rateLimited } from "../_rate-limit";
import { demoSession, sessionActorKey } from "../_session";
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
      item: safeAgentField(optionalString(fields.item, "物品", 90))?.slice(0, 90),
      features: safeAgentField(optionalString(fields.features, "特征", 220))?.slice(0, 220),
      color: safeAgentField(optionalString(fields.color, "颜色", 30))?.slice(0, 30),
      place: safeAgentField(optionalString(fields.place, "地点", 120))?.slice(0, 120),
      time: safeAgentField(optionalString(fields.time, "时间", 80))?.slice(0, 80),
      category: fields.category === undefined ? undefined : choice(fields.category, ITEM_CATEGORIES, "物品分类"),
    },
    asked: draft.asked.map(field => choice(field, AGENT_FIELDS, "追问字段")),
    pending: draft.pending === undefined ? undefined : choice(draft.pending, AGENT_FIELDS, "当前追问"),
  };
}

function readHistory(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalid("对话历史无效。");
  return safeAgentHistory(value);
}

export function POST(request: Request) {
  return rateLimited(request, async () => {
    const rawSession = await demoSession();
    if (!rawSession) throw new ApiError(401, "session_required", "请刷新页面开启演示会话。");
    const session = sessionActorKey(rawSession);
    const input = await readObject(request, IMAGE_JSON_LIMIT);
    const id = taskId(input.id);
    const message = optionalString(input.message, "消息", 500) ?? "";
    const photo = optionalString(input.imageBase64, "图片", IMAGE_JSON_LIMIT);
    if (!message && !photo) invalid("请发送消息或上传照片。");
    const image = photo ? imageDataUrl(photo) : undefined;
    const draft = readDraft(input.draft);
    const blocked = guardUserInput(message, Boolean(draft.pending));
    if (blocked) return json<AgentTurnResult>({ draft, reply: blocked.reply });
    const history = readHistory(input.history);
    const database = await readDatabase();
    const existingTask = getAgentTask(database, id, session);
    const [turn, photoEmbedding] = await Promise.all([
      advanceDialogue(draft, redactAgentText(message), image, history, Boolean(existingTask),
        () => buildPublicCampusContext(database.items.map(publicItem))),
      image ? saveAgentPhoto(id, session, image) : Promise.resolve(undefined),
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
      ? await updateAgentTask(id, session, turn.draft.details, intent, photoEmbedding)
      : await createAgentTask(id, session, turn.draft.details, intent);
    if (!task) throw new ApiError(404, "agent_task_missing", "这条监控任务已失效，可以新建一条。");
    const updatedNotice = existingTask && turn.cluesUpdated
      ? (task.initial.length
        ? `已根据新线索重新比对，目前找到 ${task.initial.length} 条可能匹配的记录，持续监控中。`
        : "已更新线索并重新比对，暂时还没有新增匹配，有新动态我会继续提醒你。")
      : undefined;
    const defaultReply = intent === "found"
      ? (task.initial.length
        ? "帮你查到可能匹配的寻车记录了。已开启持续留意，有新报失也会自动提醒；也可以点下方按钮一键上报无主车辆。"
        : "暂时还没有匹配的寻车记录。已帮你持续留意，有新报失会自动提醒；建议点下方按钮一键上报无主车辆，方便车主认领。")
      : (task.initial.length
        ? "帮你建好寻车任务了。先看看这几辆可能匹配的车辆。已帮你持续留意，有新无主车辆上报会自动比对。"
        : "帮你建好寻车任务了。暂时没有合适的结果。已帮你持续留意，有新无主车辆上报会自动比对。");
    const reply = task.id !== id ? "已有相同车辆和地点的寻车任务，已为你打开原任务。" : updatedNotice ?? defaultReply;
    return json<AgentTurnResult>({ draft: { intent, details: task.details, asked: turn.draft.asked }, reply, task });
  });
}

export function GET(request: Request) {
  return rateLimited(request, async () => {
    const rawSession = await demoSession();
    if (!rawSession) throw new ApiError(401, "session_required", "请刷新页面开启演示会话。");
    const session = sessionActorKey(rawSession);
    const id = taskId(new URL(request.url).searchParams.get("task") ?? undefined);
    const task = getAgentTask(await readDatabase(), id, session);
    if (!task) throw new ApiError(404, "agent_task_missing", "没有找到这条寻车任务。");
    return json(task);
  });
}
