"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { AGENT_FIELDS, type AgentDetails, type AgentDraft, type AgentHistoryEntry, type AgentTask } from "@/types/agent";
import type { DiscoveryMatch, PostType } from "@/types/api";
import { useDemoRole } from "./demo-shell";
import { MatchCards } from "./match-results";

interface Turn { question: string; answer: string; hasPhoto?: boolean }
interface CachedTaskView {
  initial: DiscoveryMatch[];
  updates: DiscoveryMatch[];
}
interface Conversation {
  id: string;
  draft: AgentDraft;
  turns: Turn[];
  started?: boolean;
  cachedMatches?: CachedTaskView;
}
interface History { version?: number; activeId?: string; conversations: Conversation[] }

function formatAssistantReply(reply: string) {
  return reply
    .replace(/跨模态(?:向量)?/gi, "")
    .replace(/(?:768\s*维\s*)?(?:embedding|向量)/gi, "检索")
    .replace(/\bAI\s*/gi, "");
}

interface MonitorStatus {
  taskId: string;
  state: "active" | "temporary_error" | "invalid";
  message?: string;
}

interface CampusAgentProps {
  initialQuery?: string;
  initialIntent?: PostType;
  initialTask?: string;
}

const storageKey = "campus:agent-conversations";
const storageEvent = "campus:agent-conversations-changed";
const emptyHistory = "{}";
const labels = { item: "车辆", features: "特征", place: "停放点", time: "时间" };
const startersByIntent: Record<PostType, readonly string[]> = {
  lost: [
    "昨天在中11楼食堂门口丢了白色捷安特",
    "在李文正图书馆东侧车棚丢了薄荷绿爱玛电动车",
    "在弘文楼门口发现一辆无人认领的黑红色美利达山地车",
  ],
  found: [
    "在中11楼食堂门口发现一辆无人认领的白色捷安特",
    "在东区食堂门口发现一辆长期停放的黑色电动车",
    "在李文正图书馆旁发现一辆灰色九号滑板车",
  ],
};
const quickRepliesByField: Partial<Record<(typeof AGENT_FIELDS)[number], readonly string[]>> = {
  place: ["中11楼食堂门口", "李文正图书馆", "弘文楼", "中区大操场", "东区食堂", "记不清停放点"],
  time: ["今天", "昨天", "前天", "记不清时间"],
  features: ["没有明显特征，直接找"],
};
let memoryHistory: string | undefined;

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(storageEvent, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(storageEvent, update);
  };
}

function snapshot() {
  if (memoryHistory !== undefined) return memoryHistory;
  try { return localStorage.getItem(storageKey) ?? emptyHistory; }
  catch { return emptyHistory; }
}

const HISTORY_VERSION = 2;

function isBrokenLegacyConversation(conv: Conversation, legacy: boolean): boolean {
  const hasMisreadReply = conv.turns?.some(
    (turn) => /(?:丢了|遗失|掉了)/u.test(turn.question) && /捡到的吗|拾到的吗/u.test(turn.answer),
  );
  if (hasMisreadReply) return true;
  if (legacy && conv.started && !conv.cachedMatches) return true;
  return false;
}

function readHistory(raw: string): History {
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value?.conversations)) {
      const legacy = value.version !== HISTORY_VERSION;
      const cleaned = value.conversations.filter((conv: Conversation) => !isBrokenLegacyConversation(conv, legacy));
      const activeId = cleaned.some((conv: Conversation) => conv.id === value.activeId) ? value.activeId : undefined;
      return { version: HISTORY_VERSION, activeId, conversations: cleaned };
    }
  } catch { /* Recover from invalid browser storage. */ }
  return { version: HISTORY_VERSION, conversations: [] };
}

const MAX_STORED_CONVERSATIONS = 20;

function saveHistory(history: History) {
  const trimmed: History = {
    version: HISTORY_VERSION,
    activeId: history.activeId,
    conversations: history.conversations.slice(-MAX_STORED_CONVERSATIONS),
  };
  const raw = JSON.stringify(trimmed);
  try { localStorage.setItem(storageKey, raw); }
  catch { memoryHistory = raw; }
  window.dispatchEvent(new Event(storageEvent));
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

function compactForCache(matches: DiscoveryMatch[]): DiscoveryMatch[] {
  return matches.slice(0, 5).map(match => ({
    ...match,
    item: {
      ...match.item,
      imageUrl: match.item.imageUrl && match.item.imageUrl.length > 2048 ? undefined : match.item.imageUrl,
    },
  }));
}

function inferColorFromText(text: string): string | undefined {
  return text.match(/([黑白红蓝绿灰黄紫粉橙银金棕米]色|深蓝|浅蓝|米白|藏青|透明)/u)?.[1];
}

function toLocalDateTimeValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function inferOccurredAt(timeText?: string): string | undefined {
  if (!timeText) return undefined;
  const now = new Date();
  const iso = timeText.match(/\b(\d{4})-(\d{2})-(\d{2})\b/u);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}T12:00`;
  const md = timeText.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]/u);
  if (md) {
    const year = md[1] ?? String(now.getFullYear());
    return `${year}-${md[2].padStart(2, "0")}-${md[3].padStart(2, "0")}T12:00`;
  }
  if (/前天/u.test(timeText)) return toLocalDateTimeValue(new Date(now.getTime() - 48 * 3600_000));
  if (/昨天|昨晚/u.test(timeText)) return toLocalDateTimeValue(new Date(now.getTime() - 24 * 3600_000));
  if (/今天|今早|今晨|刚刚/u.test(timeText)) return toLocalDateTimeValue(now);
  return undefined;
}

function buildPublishHref(details: AgentDetails, intent: PostType) {
  const query: Record<string, string> = { type: intent };
  const color = details.color || inferColorFromText(`${details.features ?? ""} ${details.item ?? ""}`);
  const featureParts = (details.features ?? "").split(/[、，, ]+/u).map(part => part.trim()).filter(Boolean);
  const shortModifier = featureParts.find(part => part !== color && part.length <= 4 && !/贴纸|挂件|划痕/u.test(part));
  if (details.item) {
    const base = details.item;
    const prefix = [
      color && !base.includes(color) ? color : "",
      shortModifier && !base.includes(shortModifier) ? shortModifier : "",
    ].join("");
    query.title = `${prefix}${base}`.slice(0, 90);
  }
  const verb = intent === "found" ? "发现" : "遗失";
  const parts: string[] = [];
  if (details.time) parts.push(details.time);
  if (details.place) parts.push(`在${details.place}`);
  if (query.title) parts.push(`${verb}${query.title}`);
  if (details.features) parts.push(`特征：${details.features}`);
  const desc = parts.join("，");
  if (desc) query.description = desc;
  if (details.place) query.place = details.place;
  if (details.category) query.category = details.category;
  if (color) query.color = color;
  const occurredAt = inferOccurredAt(details.time);
  if (occurredAt) query.occurredAt = occurredAt;
  return { pathname: "/publish", query };
}

export function readAgentWatchTasks() {
  return readHistory(snapshot()).conversations.flatMap(thread => {
    if (!thread.started || !thread.draft.details.item) return [];
    const intent: PostType = thread.draft.intent === "found" ? "found" : "lost";
    return [{ id: thread.id, title: thread.draft.details.item, intent }];
  });
}

export function CampusAgent({ initialQuery, initialIntent, initialTask }: CampusAgentProps) {
  const role = useDemoRole();
  const history = readHistory(useSyncExternalStore(subscribe, snapshot, () => emptyHistory));
  const conversation = history.conversations.find(item => item.id === history.activeId);
  const [preferredIntent, setPreferredIntent] = useState<PostType>(initialIntent ?? (role === "finder" ? "found" : "lost"));
  const [text, setText] = useState(initialQuery ?? "");
  const [photo, setPhoto] = useState<{ dataUrl: string; name: string }>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [waiting, setWaiting] = useState<{ text: string; photoUrl?: string; label: string }>();
  const [error, setError] = useState("");
  const [monitorStatus, setMonitorStatus] = useState<MonitorStatus>();
  const [monitorRevision, setMonitorRevision] = useState(0);
  const [statusFeedback, setStatusFeedback] = useState("");
  const [task, setTask] = useState<AgentTask>();
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const feedbackTimer = useRef<number | undefined>(undefined);
  const inFlight = useRef(false);
  const turnRevision = useRef(0);
  const log = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const activeTaskId = conversation?.started ? conversation.id : undefined;
  const activeMonitor = activeTaskId && monitorStatus?.taskId === activeTaskId ? monitorStatus : undefined;
  const monitorState = activeMonitor?.state ?? "active";
  const monitorMessage = activeMonitor?.message;
  const liveTask = task?.id === activeTaskId ? task : undefined;
  const views = liveTask ?? (activeTaskId && conversation?.cachedMatches
    ? {
        id: activeTaskId,
        intent: conversation.draft.intent ?? preferredIntent,
        details: conversation.draft.details,
        initial: conversation.cachedMatches.initial,
        updates: conversation.cachedMatches.updates,
      }
    : undefined);
  const turns = conversation?.turns ?? [];
  const details = conversation?.draft.details ?? {};
  const intent: PostType = conversation?.draft.intent ?? views?.intent ?? preferredIntent;
  const isFound = intent === "found";
  const filledCount = AGENT_FIELDS.filter(field => Boolean(details[field])).length;
  const summaryChips = [details.item, details.place, details.time].filter(Boolean);
  const starters = startersByIntent[intent];

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.version !== HISTORY_VERSION) saveHistory(readHistory(raw));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (initialTask) {
      const latest = readHistory(snapshot());
      if (latest.conversations.some(item => item.id === initialTask)) {
        saveHistory({ ...latest, activeId: initialTask });
      }
      return;
    }
    if (!initialQuery && !initialIntent) return;
    const latest = readHistory(snapshot());
    const target = initialQuery ? undefined : latest.conversations.filter(item => item.started && (item.draft.intent ?? "lost") === initialIntent).at(-1);
    if (latest.activeId !== target?.id) saveHistory({ ...latest, activeId: target?.id });
  }, [initialQuery, initialIntent, initialTask]);

  useEffect(() => {
    if (!activeTaskId) return;
    const controller = new AbortController();
    let checking = false;
    let missing = false;
    async function refresh() {
      if (!activeTaskId || checking || missing || document.hidden || inFlight.current) return;
      checking = true;
      const revision = turnRevision.current;
      try {
        const state = await campusApi.agentTask(activeTaskId, controller.signal);
        if (!controller.signal.aborted && revision === turnRevision.current) {
          setTask(state);
          setMonitorStatus({ taskId: activeTaskId, state: "active" });
          const latest = readHistory(snapshot());
          const cachedMatches: CachedTaskView = {
            initial: compactForCache(state.initial),
            updates: compactForCache(state.updates),
          };
          saveHistory({
            ...latest,
            conversations: latest.conversations.map(item =>
              item.id === activeTaskId ? { ...item, cachedMatches } : item),
          });
        }
      } catch (error) {
        if (controller.signal.aborted || revision !== turnRevision.current) return;
        missing = error instanceof CampusApiError && error.status === 404;
        setMonitorStatus(
          missing
            ? { taskId: activeTaskId, state: "invalid", message: "这条监控任务已失效，可以新建一条。" }
            : { taskId: activeTaskId, state: "temporary_error", message: "暂时无法检查新动态，连接恢复后会继续。" },
        );
      } finally {
        checking = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [activeTaskId, monitorRevision]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [conversation?.id, turns.length, waiting, views?.initial.length, views?.updates.length]);

  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  function announce(msg: string) {
    setStatusFeedback(msg);
    window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => setStatusFeedback(""), 2400);
  }

  function select(id?: string) {
    setText("");
    setPhoto(undefined);
    if (fileInput.current) fileInput.current.value = "";
    setError("");
    setMonitorStatus(undefined);
    setConfirmDeleteId(undefined);
    setConfirmClearAll(false);
    setNotesExpanded(false);
    const latest = readHistory(snapshot());
    saveHistory({ ...latest, activeId: id });
    if (id) {
      const target = latest.conversations.find(item => item.id === id);
      announce(`已切换对话${target?.draft.details.item ? `「${target.draft.details.item}」` : ""}`);
    } else if (conversation) {
      announce("已开启新对话");
    }
  }

  function deleteConversation(id: string) {
    if (waiting) return;
    const latest = readHistory(snapshot());
    const target = latest.conversations.find(item => item.id === id);
    const remaining = latest.conversations.filter(item => item.id !== id);
    const deletingActive = latest.activeId === id;
    const nextActiveId = deletingActive ? remaining.at(-1)?.id : latest.activeId;
    saveHistory({ ...latest, activeId: nextActiveId, conversations: remaining });
    setPhotoPreviews((prev) => {
      const prefix = `${id}:`;
      if (!Object.keys(prev).some(key => key.startsWith(prefix))) return prev;
      return Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith(prefix)));
    });
    setConfirmDeleteId(undefined);
    setConfirmClearAll(false);
    if (deletingActive) {
      setText("");
      setPhoto(undefined);
      if (fileInput.current) fileInput.current.value = "";
      setError("");
      setMonitorStatus(undefined);
    }
    if (task?.id === id) setTask(undefined);
    announce(`已删除对话${target?.draft.details.item ? `「${target.draft.details.item}」` : ""}`);
  }

  function clearAllConversations() {
    if (waiting) return;
    saveHistory({ version: HISTORY_VERSION, conversations: [] });
    setPhotoPreviews({});
    setConfirmDeleteId(undefined);
    setConfirmClearAll(false);
    setText("");
    setPhoto(undefined);
    if (fileInput.current) fileInput.current.value = "";
    setError("");
    setMonitorStatus(undefined);
    setTask(undefined);
    setNotesExpanded(false);
    announce("已清空历史对话");
  }

  function switchIntent(next: PostType) {
    setPreferredIntent(next);
    if (conversation && !conversation.started && !conversation.turns.length) {
      const latest = readHistory(snapshot());
      saveHistory({
        ...latest,
        conversations: latest.conversations.map(item => item.id === conversation.id
          ? { ...item, draft: { ...item.draft, intent: next } } : item),
      });
    }
  }

  async function pickPhoto(file?: File) {
    if (!file || inFlight.current) return;
    setError("");
    setPhotoBusy(true);
    try {
      const dataUrl = await preparePhoto(file);
      setPhoto({ dataUrl, name: file.name });
    } catch (err) {
      setError(err instanceof Error ? (err instanceof DOMException ? "图片无法打开，请换一张照片。" : err.message) : "图片处理失败。");
      if (fileInput.current) fileInput.current.value = "";
    } finally {
      setPhotoBusy(false);
    }
  }

  async function send(message: string, image?: { dataUrl: string; name: string }) {
    if ((!message && !image) || inFlight.current) return;
    turnRevision.current++;
    inFlight.current = true;
    const baseDraft: AgentDraft = { intent: preferredIntent, details: {}, asked: [] };
    const current = conversation ?? { id: newId(), turns: [], draft: baseDraft };
    const latest = readHistory(snapshot());
    if (!conversation) saveHistory({ activeId: current.id, conversations: [...latest.conversations, current] });
    setError("");
    setText("");
    setPhoto(undefined);
    if (fileInput.current) fileInput.current.value = "";
    const displayQuestion = message || "已上传车辆照片";
    const isDirectSearch = /就这些|只有这些|开始找|先帮我找|直接找|开始匹配|立即查/u.test(message);
    const waitingLabel = image ? "正在识别照片" : isDirectSearch ? "正在检索匹配" : "正在思考中";
    setWaiting({ text: displayQuestion, photoUrl: image?.dataUrl, label: waitingLabel });
    const recentHistory: AgentHistoryEntry[] = current.turns.slice(-5).flatMap(turn => [
      { role: "user", text: turn.question },
      { role: "assistant", text: turn.answer },
    ]);
    try {
      const result = await campusApi.agentTurn(current.id, current.draft, message, image?.dataUrl, recentHistory);
      const nextHistory = readHistory(snapshot());
      const targetId = result.task?.id ?? current.id;
      const target = targetId === current.id ? current
        : nextHistory.conversations.find(item => item.id === targetId) ?? { ...current, id: targetId };
      const turnIndex = target.turns.length;
      if (image?.dataUrl) {
        setPhotoPreviews((prev) => ({ ...prev, [`${targetId}:${turnIndex}`]: image.dataUrl }));
      }
      const updated: Conversation = {
        ...target,
        draft: result.draft,
        started: target.started || Boolean(result.task),
        cachedMatches: result.task
          ? { initial: compactForCache(result.task.initial), updates: compactForCache(result.task.updates) }
          : target.cachedMatches,
        turns: [...target.turns, { question: displayQuestion, answer: result.reply, hasPhoto: Boolean(image) }],
      };
      const conversations = nextHistory.conversations.filter(item => targetId === current.id || item.id !== current.id);
      const updatedThreads = conversations.some(item => item.id === targetId)
        ? conversations.map(item => item.id === targetId ? updated : item)
        : [...conversations, updated];
      saveHistory({ ...nextHistory, activeId: targetId, conversations: updatedThreads });
      if (result.task) {
        setTask(result.task);
        setMonitorStatus({ taskId: targetId, state: "active" });
        setMonitorRevision(r => r + 1);
      }
      const changedFields = AGENT_FIELDS.filter(field => result.draft.details[field] && result.draft.details[field] !== current.draft.details[field]);
      if (targetId !== current.id) {
        announce("已打开原寻车任务");
      } else if (changedFields.length) {
        announce(`已记录：${changedFields.map(field => labels[field]).join("、")}`);
      }
    } catch (error) {
      setError(getErrorMessage(error));
      setText(message);
      if (image) setPhoto(image);
      if (window.matchMedia?.("(pointer: fine)").matches) {
        window.requestAnimationFrame(() => input.current?.focus());
      }
    } finally {
      inFlight.current = false;
      setWaiting(undefined);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(text.trim(), photo);
  }

  const publishHref = details.item ? buildPublishHref(details, intent) : undefined;
  const hasHistory = history.conversations.length > 0;
  const recentThreads = [...history.conversations].reverse();
  const quickReplies = !conversation?.started && !waiting && conversation?.draft.pending
    ? quickRepliesByField[conversation.draft.pending]
    : undefined;

  const stagePill = conversation?.started
    ? monitorState === "invalid"
      ? { stage: "invalid", label: "任务已失效" }
      : monitorState === "temporary_error"
        ? { stage: "warning", label: "暂时无法检查" }
        : { stage: "monitoring", label: "持续留意中" }
    : views?.initial.length
      ? { stage: "matched", label: `找到 ${views.initial.length} 条` }
      : { stage: "collecting", label: "收集线索中" };

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width agent-page">
      <div className="agent-layout">
        <aside className="campus-panel agent-notes" aria-labelledby="agent-notes-title">
          <div className="agent-notes-head">
            <div className="flex min-w-0 items-center gap-2">
              <h2 id="agent-notes-title" className="shrink-0">已记录线索</h2>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-campus-ink tabular-nums">
                {filledCount}/{AGENT_FIELDS.length}
              </span>
              {summaryChips.length > 0 && (
                <span className="agent-notes-inline truncate text-xs font-medium text-campus-muted">
                  {summaryChips.join(" · ")}
                </span>
              )}
            </div>
            <div className="agent-notes-mobile-actions">
              {hasHistory && (
                <button type="button" className="agent-mini-btn" disabled={Boolean(waiting)} onClick={() => select()}>
                  + 新对话
                </button>
              )}
              <button
                type="button"
                className="agent-mini-btn"
                aria-expanded={notesExpanded}
                aria-controls="agent-notes-body"
                onClick={() => setNotesExpanded(open => !open)}
              >
                {notesExpanded ? "收起" : "详情"}
              </button>
            </div>
          </div>

          <div id="agent-notes-body" className="agent-notes-body" data-expanded={notesExpanded}>
            <dl className="agent-field-list" aria-live="polite">
              {AGENT_FIELDS.map(field => {
                const filled = Boolean(details[field]);
                return (
                  <div key={field} className={`agent-field-chip ${filled ? "agent-field-chip--filled" : ""}`}>
                    <dt>{labels[field]}</dt>
                    <dd className={filled ? undefined : "text-campus-muted font-normal"}>{details[field] ?? "待补充"}</dd>
                  </div>
                );
              })}
            </dl>
            {publishHref && (
              <Link href={publishHref} className="campus-button mt-3 w-full text-xs">
                {isFound ? "带入线索上报无主车" : "带入线索发布寻车"}
              </Link>
            )}
            {hasHistory && (
              <div className="agent-history" aria-labelledby="agent-history-heading">
                <div className="agent-history-head">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <h3 id="agent-history-heading" className="text-xs font-bold text-campus-ink">历史对话</h3>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-campus-muted tabular-nums">
                      {history.conversations.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {history.conversations.length >= 2 && (
                      confirmClearAll ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px]">
                          <button type="button" className="font-semibold text-red-700 hover:underline" disabled={Boolean(waiting)}
                            onClick={clearAllConversations}>确认清空</button>
                          <button type="button" className="text-campus-muted hover:underline" disabled={Boolean(waiting)}
                            onClick={() => setConfirmClearAll(false)}>取消</button>
                        </span>
                      ) : (
                        <button type="button" className="text-[11px] font-medium text-campus-muted hover:text-red-700" disabled={Boolean(waiting)}
                          onClick={() => { setConfirmDeleteId(undefined); setConfirmClearAll(true); }}>
                          清空
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      className="text-xs font-semibold text-campus-brand hover:underline"
                      disabled={Boolean(waiting)}
                      onClick={() => { select(); if (window.matchMedia?.("(pointer: fine)").matches) input.current?.focus(); }}
                    >
                      + 新对话
                    </button>
                  </div>
                </div>
                <ul className="agent-history-list" aria-label="对话记录列表">
                  {recentThreads.map((item) => {
                    const active = item.id === conversation?.id;
                    const itemFound = item.draft.intent === "found";
                    const title = item.draft.details.item ?? "未完成的对话";
                    const meta = [item.draft.details.place, item.started ? "持续留意中" : item.turns.length ? `${item.turns.length} 轮对话` : "草稿"].filter(Boolean).join(" · ");
                    const confirming = confirmDeleteId === item.id;
                    return (
                      <li key={item.id} className="agent-thread-item" data-active={active || undefined}>
                        {confirming ? (
                          <div className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-xs">
                            <span className="truncate font-medium text-red-700">删除「{title}」？</span>
                            <span className="flex shrink-0 items-center gap-2">
                              <button type="button" className="font-bold text-red-700 hover:underline" disabled={Boolean(waiting)}
                                onClick={() => deleteConversation(item.id)}>
                                删除
                              </button>
                              <button type="button" className="text-campus-muted hover:underline" disabled={Boolean(waiting)}
                                onClick={() => setConfirmDeleteId(undefined)}>
                                取消
                              </button>
                            </span>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="agent-thread-select"
                              aria-current={active ? "true" : undefined}
                              disabled={Boolean(waiting)}
                              onClick={() => select(item.id)}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="agent-thread-badge" data-type={itemFound ? "found" : "lost"}>
                                  {itemFound ? "无主车" : "寻车"}
                                </span>
                                <span className="truncate text-[13px] font-semibold text-campus-ink">{title}</span>
                              </span>
                              <span className="block truncate text-[11px] text-campus-muted">{meta}</span>
                            </button>
                            <button
                              type="button"
                              className="agent-thread-delete"
                              aria-label={`删除对话「${title}」`}
                              title="删除这条对话"
                              disabled={Boolean(waiting)}
                              onClick={() => { setConfirmClearAll(false); setConfirmDeleteId(item.id); }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 6h18" />
                                <path d="M8 6V4h8v2" />
                                <path d="M19 6l-1 14H6L5 6" />
                              </svg>
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </aside>

        <section className="agent-chat" aria-label="小智寻车助手对话">
          <div className="agent-chat-bar">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-campus-ink">小智寻车助手</h1>
              <span className="text-xs text-campus-muted">{isFound ? "无主车辆值班" : "寻车值班"}</span>
            </div>
            <div className="flex items-center gap-2">
              {!conversation?.started && !turns.length ? (
                <div className="clean-tabs" role="group" aria-label="对话模式">
                  <button type="button" aria-pressed={!isFound} onClick={() => switchIntent("lost")}>
                    我丢车了
                  </button>
                  <button type="button" aria-pressed={isFound} onClick={() => switchIntent("found")}>
                    发现无主车
                  </button>
                </div>
              ) : (
                <span className="agent-stage-pill" data-stage={stagePill.stage}>
                  {stagePill.label}
                </span>
              )}
              {hasHistory && (
                <button
                  type="button"
                  className="hidden text-xs font-semibold text-campus-brand hover:underline md:inline"
                  disabled={Boolean(waiting)}
                  onClick={() => { select(); if (window.matchMedia?.("(pointer: fine)").matches) input.current?.focus(); }}
                >
                  + 新对话
                </button>
              )}
            </div>
          </div>

          <ol ref={log} className="agent-log" role="log" aria-label="对话消息">
            {summaryChips.length > 0 && (
              <li className="flex justify-center md:hidden">
                <span className="rounded-full bg-slate-200/80 px-3 py-1 text-[11.5px] font-medium text-slate-600">
                  已记录：{summaryChips.join(" · ")}
                </span>
              </li>
            )}
            <li className="agent-row">
              <p className="agent-bubble">
                <span className="sr-only">小智</span>
                {isFound
                  ? "发现了什么无主车辆？发照片或说说品牌、颜色与停放点，我帮你查找车主。"
                  : "丢车或发现无主车辆都可以直接发消息或照片，我帮你跨模态检索并持续留意。"}
              </p>
            </li>
            {!turns.length && !waiting && !conversation?.started && (
              <li className="agent-starters" aria-label="快捷示例">
                {starters.map(sample => (
                  <button key={sample} type="button" className="agent-starter-btn"
                    onClick={() => void send(sample)}>
                    <span>{sample}</span>
                    <span className="shrink-0 text-xs font-semibold text-campus-brand" aria-hidden="true">›</span>
                  </button>
                ))}
              </li>
            )}
            {turns.map((turn, index) => {
              const thumb = conversation ? photoPreviews[`${conversation.id}:${index}`] : undefined;
              return (
                <li className="agent-exchange" key={index}>
                  <div className="agent-bubble agent-user">
                    <span className="sr-only">你</span>
                    {thumb && (
                      <Image unoptimized src={thumb} alt="上传的车辆照片" width={200} height={140}
                        className="mb-2 max-h-40 w-auto rounded-lg object-cover" />
                    )}
                    <p>{turn.question}</p>
                  </div>
                  <div className="agent-row">
                    <p className="agent-bubble"><span className="sr-only">小智</span>{formatAssistantReply(turn.answer)}</p>
                  </div>
                </li>
              );
            })}
            {views?.initial.length ? (
              <li className="agent-matches"><MatchCards matches={views.initial} /></li>
            ) : null}
            {conversation?.started && publishHref && (
              <li className="agent-publish-card">
                <p className="min-w-0 text-sm font-semibold text-campus-ink">
                  {isFound ? `上报「${details.item}」无主车辆` : `发布「${details.item}」寻车启事`}
                </p>
                <Link href={publishHref} className={isFound ? "campus-button min-h-9 shrink-0 px-3.5 text-xs" : "campus-button campus-button--secondary min-h-9 shrink-0 px-3.5 text-xs"}>
                  {isFound ? "上报无主车 ›" : "发布寻车 ›"}
                </Link>
              </li>
            )}
            {views?.updates.map(match => (
              <li key={match.item.id} className="agent-matches agent-live-push space-y-2">
                <span className="status-tag" data-status="open">
                  {isFound ? "新寻车提醒" : "新无主车辆提醒"}
                </span>
                <MatchCards matches={[match]} />
              </li>
            ))}
            {waiting && (
              <li className="agent-exchange">
                <div className="agent-bubble agent-user">
                  {waiting.photoUrl && (
                    <Image unoptimized src={waiting.photoUrl} alt="" width={200} height={140}
                      className="mb-2 max-h-40 w-auto rounded-lg object-cover" />
                  )}
                  <p>{waiting.text}</p>
                </div>
                <div className="agent-row">
                  <p className="agent-bubble text-campus-muted inline-flex items-center gap-2">
                    {waiting.label}
                    <span className="agent-typing" aria-hidden="true"><i /><i /><i /></span>
                  </p>
                </div>
              </li>
            )}
          </ol>

          <form className="agent-composer" onSubmit={submit}>
            {statusFeedback && (
              <p className="rounded-md bg-campus-soft px-2.5 py-1 text-xs font-medium text-campus-brand" role="status" aria-live="polite">
                {statusFeedback}
              </p>
            )}
            {error && <p className="text-xs text-red-800" role="alert">{error}</p>}
            {monitorMessage && (
              <p className={monitorState === "invalid" ? "text-xs font-medium text-red-800" : "text-xs text-amber-800"} role="status">
                {monitorMessage}
              </p>
            )}
            {conversation?.started && (
              <div className="flex items-center justify-between gap-2">
                <p className="agent-task-status truncate" data-state={monitorState} role="status">
                  {monitorState === "invalid"
                    ? "任务已失效"
                    : monitorState === "temporary_error"
                      ? "暂时无法检查"
                      : isFound ? "持续留意新寻车中" : "持续留意新无主车辆中"}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  {publishHref && (
                    <Link href={publishHref} className="agent-mini-btn">
                      {isFound ? "上报无主车" : "发布寻车"}
                    </Link>
                  )}
                  <button type="button" className="agent-mini-btn hidden md:inline-flex"
                    onClick={() => { select(); if (window.matchMedia?.("(pointer: fine)").matches) input.current?.focus(); }}>
                    + 新对话
                  </button>
                </div>
              </div>
            )}
            {photo && (
              <div className="agent-photo-preview">
                <Image unoptimized src={photo.dataUrl} alt="" width={44} height={44} className="size-11 rounded-md object-cover" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-campus-ink">{photo.name}</span>
                <button type="button" className="text-xs font-semibold text-campus-muted hover:text-red-700"
                  onClick={() => { setPhoto(undefined); if (fileInput.current) fileInput.current.value = ""; }}>移除</button>
              </div>
            )}
            {quickReplies && (
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto" aria-label="快捷回复">
                {quickReplies.map(option => (
                  <button
                    key={option}
                    type="button"
                    className="agent-mini-btn shrink-0"
                    onClick={() => void send(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <div className="agent-input-row">
              <label className="agent-photo-btn" title="上传照片">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1.4-1.8h4.2L15.5 5h2A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10Z" /><circle cx="12" cy="12.5" r="3" />
                </svg>
                <span className="sr-only">上传照片</span>
                <input ref={fileInput} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                  disabled={Boolean(waiting) || photoBusy} onChange={event => void pickPhoto(event.target.files?.[0])} />
              </label>
              <input ref={input} className="campus-control bg-campus-bg/70" aria-label="给小智发消息" value={text}
                onChange={event => setText(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
                    event.preventDefault();
                  }
                }}
                disabled={Boolean(waiting)}
                placeholder={photoBusy
                  ? "正在处理照片…"
                  : conversation?.started
                    ? "补充新线索重新查找，或继续提问"
                    : "输入描述或上传照片…"}
                maxLength={500} enterKeyHint="send" />
              <button className="campus-button" type="submit" disabled={Boolean(waiting) || photoBusy || (!text.trim() && !photo)}>发送</button>
            </div>
            {!conversation?.started && Boolean(details.item) && (
              <div className="flex flex-wrap items-center gap-2">
                <button className="agent-start" type="button" disabled={Boolean(waiting)}
                  onClick={() => void send(isFound ? "帮我查车主" : "开始找")}>
                  {isFound ? "就这些，立即查找车主 ›" : "就这些，立即查找 ›"}
                </button>
                {publishHref && (
                  <Link href={publishHref} className="px-1 text-xs font-semibold text-campus-brand hover:underline">
                    {isFound ? "直接上报无主车" : "直接发布寻车"}
                  </Link>
                )}
              </div>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
