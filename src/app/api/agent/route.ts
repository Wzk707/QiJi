import { advanceDialogue } from "@/lib/ai/agent-dialogue";
import { createAgentTask, getAgentTask } from "@/lib/ai/agent-tasks";
import { AGENT_FIELDS, type AgentDraft } from "@/types/agent";
import { ITEM_CATEGORIES } from "@/types/api";
import { ApiError, json, respond } from "../_http";
import { choice, invalid, optionalString, readObject, requiredString } from "../_validation";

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
    details: {
      item: optionalString(fields.item, "物品", 90),
      features: optionalString(fields.features, "特征", 220),
      place: optionalString(fields.place, "地点", 120),
      time: optionalString(fields.time, "时间", 80),
      category: fields.category === undefined ? undefined : choice(fields.category, ITEM_CATEGORIES, "物品分类"),
    },
    asked: draft.asked.map(field => choice(field, AGENT_FIELDS, "追问字段")),
    pending: draft.pending === undefined ? undefined : choice(draft.pending, AGENT_FIELDS, "当前追问"),
  };
}

export function POST(request: Request) {
  return respond(async () => {
    const input = await readObject(request);
    const id = taskId(input.id);
    const message = requiredString(input.message, "消息", 500);
    const draft = readDraft(input.draft);
    const turn = await advanceDialogue(draft, message);
    if (!turn.ready) return json({ draft: turn.draft, reply: turn.reply });
    const task = await createAgentTask(id, turn.draft.details);
    const watch = "已帮你持续盯着，有新招领会自动比对。";
    const reply = task.initial.length
      ? "帮你建好寻物任务了。先看看这几件可能匹配的物品。" + watch
      : "帮你建好寻物任务了。暂时没有合适的结果。" + watch;
    return json({ draft: { details: task.details, asked: turn.draft.asked }, reply, task });
  });
}

export function GET(request: Request) {
  return respond(async () => {
    const id = taskId(new URL(request.url).searchParams.get("task") ?? undefined);
    const task = await getAgentTask(id);
    if (!task) throw new ApiError(404, "agent_task_missing", "没有找到这条寻物任务。");
    return json(task);
  });
}
