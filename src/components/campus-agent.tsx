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

interface MonitorStatus {
  taskId: string;
  state: "active" | "temporary_error" | "invalid";
  message?: string;
}

interface CampusAgentProps {
  initialQuery?: string;
  initialIntent?: PostType;
}

const storageKey = "campus:agent-conversations";
const storageEvent = "campus:agent-conversations-changed";
const emptyHistory = "{}";
const labels = { item: "物品", features: "特征", place: "地点", time: "时间" };
const startersByIntent: Record<PostType, readonly string[]> = {
  lost: [
    "我昨天在图书馆丢了把黑色折叠伞",
    "午饭后在渭庄食堂掉了白色蓝牙耳机",
    "我在操场捡到一个绿色水杯，帮我查一下有没有人丢",
  ],
  found: [
    "我在图书馆捡到一把黑色折叠伞，帮我查一下有没有人丢",
    "在操场捡到一个水杯，帮我找失主",
    "在渭庄食堂捡到白色蓝牙耳机，查一下有没有人丢失",
  ],
};
const quickRepliesByField: Partial<Record<(typeof AGENT_FIELDS)[number], readonly string[]>> = {
  place: ["李文正图书馆", "渭庄食堂", "弘文楼", "渭庄大操场", "东区食堂", "记不清地点"],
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
  const match = text.match(/([黑白红蓝绿灰黄紫粉橙银金棕米]色|深蓝|浅蓝|米白|藏青|透明)/u)?.[1];
  return match;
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
    const base = details.item === "伞" ? (shortModifier ? "伞" : "雨伞") : details.item;
    const prefix = [
      color && !base.includes(color) ? color : "",
      shortModifier && !base.includes(shortModifier) ? shortModifier : "",
    ].join("");
    query.title = `${prefix}${base}`.slice(0, 90);
  }
  const verb = intent === "found" ? "拾到" : "遗失";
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

export function CampusAgent({ initialQuery, initialIntent }: CampusAgentProps) {
  const role = useDemoRole();
  const history = readHistory(useSyncExternalStore(subscribe, snapshot, () => emptyHistory));
  const conversation = history.conversations.find(item => item.id === history.activeId);
  const [preferredIntent, setPreferredIntent] = useState<PostType>(initialIntent ?? (role === "finder" ? "found" : "lost"));
  const [text, setText] = useState(initialQuery ?? "");
  const [photo, setPhoto] = useState<{ dataUrl: string; name: string }>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [waiting, setWaiting] = useState<{ text: string; photoUrl?: string }>();
  const [error, setError] = useState("");
  const [monitorStatus, setMonitorStatus] = useState<MonitorStatus>();
  const [monitorRevision, setMonitorRevision] = useState(0);
  const [statusFeedback, setStatusFeedback] = useState("");
  const [task, setTask] = useState<AgentTask>();
  const [notesExpanded, setNotesExpanded] = useState(false);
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
    if (!initialQuery) return;
    if (history.activeId) {
      saveHistory({ ...readHistory(snapshot()), activeId: undefined });
    }
    // Only reset to a fresh conversation when explicitly arriving with a prefill query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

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
    setNotesExpanded(false);
    const latest = readHistory(snapshot());
    saveHistory({ ...latest, activeId: id });
    if (id) {
      const target = latest.conversations.find(item => item.id === id);
      announce(`已切换至历史对话${target?.draft.details.item ? `「${target.draft.details.item}」` : ""}`);
    } else if (conversation) {
      announce("已开启新对话，可直接描述物品或发照片");
    }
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
    // Record the conversation ID before sending so retries reuse the same task.
    const latest = readHistory(snapshot());
    if (!conversation) saveHistory({ activeId: current.id, conversations: [...latest.conversations, current] });
    setError("");
    setText("");
    setPhoto(undefined);
    if (fileInput.current) fileInput.current.value = "";
    const displayQuestion = message || "📷 已上传物品照片";
    setWaiting({ text: displayQuestion, photoUrl: image?.dataUrl });
    const recentHistory: AgentHistoryEntry[] = current.turns.slice(-5).flatMap(turn => [
      { role: "user", text: turn.question },
      { role: "assistant", text: turn.answer },
    ]);
    try {
      const result = await campusApi.agentTurn(current.id, current.draft, message, image?.dataUrl, recentHistory);
      const turnIndex = current.turns.length;
      if (image?.dataUrl) {
        setPhotoPreviews((prev) => ({ ...prev, [`${current.id}:${turnIndex}`]: image.dataUrl }));
      }
      const updated: Conversation = {
        ...current,
        draft: result.draft,
        started: current.started || Boolean(result.task),
        cachedMatches: result.task
          ? { initial: compactForCache(result.task.initial), updates: compactForCache(result.task.updates) }
          : current.cachedMatches,
        turns: [...current.turns, { question: displayQuestion, answer: result.reply, hasPhoto: Boolean(image) }],
      };
      const nextHistory = readHistory(snapshot());
      saveHistory({ ...nextHistory, conversations: nextHistory.conversations.map(item => item.id === current.id ? updated : item) });
      if (result.task) {
        setTask(result.task);
        setMonitorStatus({ taskId: current.id, state: "active" });
        setMonitorRevision(r => r + 1);
      }
      const changedFields = AGENT_FIELDS.filter(field => result.draft.details[field] && result.draft.details[field] !== current.draft.details[field]);
      if (changedFields.length) {
        announce(`已记录更新：${changedFields.map(field => labels[field]).join("、")}`);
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
  const hasHistory = history.conversations.some(item => item.started) || Boolean(conversation?.turns.length);
  const quickReplies = !conversation?.started && !waiting && conversation?.draft.pending
    ? quickRepliesByField[conversation.draft.pending]
    : undefined;

  const stagePill = conversation?.started
    ? monitorState === "invalid"
      ? { stage: "invalid", label: "任务已失效" }
      : monitorState === "temporary_error"
        ? { stage: "warning", label: "暂时无法检查" }
        : { stage: "monitoring", label: "● 持续监控中" }
    : views?.initial.length
      ? { stage: "matched", label: `✦ 已匹配 ${views.initial.length} 条` }
      : { stage: "collecting", label: "收集线索中" };

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width agent-page">
      <header className="agent-heading flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1>小智 AI 助手</h1>
          <span className="ai-chip">✦ {isFound ? "帮找失主" : "帮找失物"}</span>
        </div>
        <span className="agent-stage-pill" data-stage={stagePill.stage}>
          {stagePill.label}
        </span>
      </header>
      <div className="agent-layout">
        <aside className="campus-panel agent-notes" aria-labelledby="agent-notes-title">
          <div className="agent-notes-head">
            <div className="flex min-w-0 items-center gap-2">
              <h2 id="agent-notes-title" className="shrink-0">已记录线索</h2>
              <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-campus-ai border border-[#dcd1f6]">
                {filledCount}/{AGENT_FIELDS.length}
              </span>
              {summaryChips.length > 0 && (
                <span className="agent-notes-inline truncate text-xs font-medium text-campus-ink">
                  {summaryChips.join(" · ")}
                </span>
              )}
            </div>
            <div className="agent-notes-mobile-actions">
              {hasHistory && (
                <button type="button" className="agent-mini-btn" disabled={Boolean(waiting)}
                  onClick={() => select()}>
                  + 新建
                </button>
              )}
              <button
                type="button"
                className="agent-mini-btn"
                aria-expanded={notesExpanded}
                aria-controls="agent-notes-body"
                onClick={() => setNotesExpanded(open => !open)}
              >
                {notesExpanded ? "收起 ▴" : "详情 ▾"}
              </button>
            </div>
          </div>

          <div id="agent-notes-body" className="agent-notes-body" data-expanded={notesExpanded}>
            <div className="agent-notes-bar" aria-hidden="true">
              <i style={{ width: `${(filledCount / AGENT_FIELDS.length) * 100}%` }} />
            </div>
            {filledCount > 0 && (
              <p className="mt-1.5 text-[11px] text-campus-muted">
                发消息可随时修正线索
              </p>
            )}
            <dl className="agent-field-list" aria-live="polite">
              {AGENT_FIELDS.map(field => {
                const filled = Boolean(details[field]);
                return (
                  <div key={field} className={`agent-field-chip ${filled ? "agent-field-chip--filled" : ""}`}>
                    <dt>{filled ? "✓ " : ""}{labels[field]}</dt>
                    <dd className={filled ? undefined : "text-campus-muted"}>{details[field] ?? "待补充"}</dd>
                  </div>
                );
              })}
            </dl>
            {publishHref && (
              <Link href={publishHref} className="campus-button mt-3 w-full text-sm">
                {isFound ? "一键发布失物招领 →" : "一键发布寻物启事 →"}
              </Link>
            )}
            {hasHistory && (
              <div className="agent-history">
                <button type="button" className="campus-button campus-button--secondary" disabled={Boolean(waiting)}
                  onClick={() => { select(); if (window.matchMedia?.("(pointer: fine)").matches) input.current?.focus(); }}>新建对话</button>
                <label>
                  <span className="sr-only">切换对话记录</span>
                  <select className="campus-control" value={conversation?.id ?? ""} disabled={Boolean(waiting)}
                    onChange={event => select(event.target.value || undefined)}>
                    <option value="">新对话</option>
                    {history.conversations.map((item, index) => (
                      <option key={item.id} value={item.id}>
                        {index + 1} · {item.draft.intent === "found" ? "[招领] " : "[寻物] "}
                        {item.draft.details.item ?? "未完成的对话"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        </aside>

        <section className="campus-panel agent-chat" aria-label="小智对话">
          <div className="agent-chat-bar">
            <span className="inline-flex items-center gap-2 font-semibold text-campus-ink">
              <span className="agent-live-dot" aria-hidden="true" />
              小智
            </span>
            {conversation?.started ? (
              monitorState === "invalid" ? (
                <span className="text-xs font-semibold text-red-700">任务已失效</span>
              ) : monitorState === "temporary_error" ? (
                <span className="text-xs font-semibold text-amber-800">暂时无法检查</span>
              ) : (
                <span className="text-xs font-semibold text-campus-ai">
                  ✦ {isFound ? "寻主持续监控中" : "寻物持续监控中"}
                </span>
              )
            ) : !turns.length ? (
              <div className="agent-mode-switch" role="group" aria-label="对话模式">
                <button type="button" aria-pressed={!isFound} onClick={() => switchIntent("lost")}>
                  我丢了
                </button>
                <button type="button" aria-pressed={isFound} onClick={() => switchIntent("found")}>
                  我捡到
                </button>
              </div>
            ) : (
              <span className="text-xs font-semibold text-campus-ai">
                {isFound ? "✦ 帮找失主模式" : "✦ 帮找失物模式"}
              </span>
            )}
          </div>

          <ol ref={log} className="agent-log" role="log" aria-label="对话消息">
            <li className="agent-row">
              <span className="agent-avatar" aria-hidden="true">✦</span>
              <p className="agent-bubble">
                <span className="sr-only">小智</span>
                {isFound
                  ? "捡到了什么？发照片或描述一下，我帮你查失主。"
                  : "丢了或捡到什么？发照片或说说特征，我马上匹配。"}
              </p>
            </li>
            {!turns.length && !waiting && !conversation?.started && (
              <li className="agent-starters" aria-label="快捷示例">
                {starters.map(sample => (
                  <button key={sample} type="button" className="agent-starter-btn"
                    onClick={() => void send(sample)}>
                    <span>{sample}</span>
                    <span className="shrink-0 text-xs font-bold text-campus-ai" aria-hidden="true">→</span>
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
                      <Image unoptimized src={thumb} alt="上传的物品照片" width={200} height={140}
                        className="mb-2 max-h-40 w-auto rounded-lg object-cover" />
                    )}
                    <p>{turn.question}</p>
                  </div>
                  <div className="agent-row">
                    <span className="agent-avatar" aria-hidden="true">✦</span>
                    <p className="agent-bubble"><span className="sr-only">小智</span>{turn.answer}</p>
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
                  {isFound ? `顺手发布「${details.item}」招领` : `顺手发布「${details.item}」寻物启事`}
                </p>
                <Link href={publishHref} className={isFound ? "campus-button min-h-9 shrink-0 px-3.5 text-xs" : "campus-button campus-button--secondary min-h-9 shrink-0 px-3.5 text-xs"}>
                  {isFound ? "一键发布招领 →" : "一键发布寻物 →"}
                </Link>
              </li>
            )}
            {views?.updates.map(match => (
              <li key={match.item.id} className="agent-matches agent-live-push">
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  <span className="ai-chip">✦ {isFound ? "实时监控命中新寻物" : "实时监控命中新招领"}</span>
                </div>
                <div className="agent-row mb-2.5">
                  <span className="agent-avatar" aria-hidden="true">✦</span>
                  <p className="agent-bubble">
                    {isFound
                      ? "刚有新的寻物启事和你捡到的物品高度匹配，来看看是不是失主。"
                      : "刚有新的招领和你的寻物任务匹配，来看看是不是这件。"}
                  </p>
                </div>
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
                  <span className="agent-avatar" aria-hidden="true">✦</span>
                  <p className="agent-bubble text-campus-muted inline-flex items-center gap-2">
                    小智正在整理线索
                    <span className="agent-typing" aria-hidden="true"><i /><i /><i /></span>
                  </p>
                </div>
              </li>
            )}
          </ol>

          <form className="agent-composer" onSubmit={submit}>
            {statusFeedback && (
              <p className="rounded-lg bg-campus-ai-soft/80 px-2.5 py-1 text-xs font-medium text-campus-ai" role="status" aria-live="polite">
                ✓ {statusFeedback}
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
                      : isFound ? "✦ 监控新寻物中" : "✦ 监控新招领中"}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  {publishHref && (
                    <Link href={publishHref} className="agent-mini-btn !border-campus-brand !bg-campus-brand !text-white">
                      {isFound ? "发布招领" : "发布寻物"}
                    </Link>
                  )}
                  <button type="button" className="agent-mini-btn"
                    onClick={() => { select(); if (window.matchMedia?.("(pointer: fine)").matches) input.current?.focus(); }}>
                    + 新对话
                  </button>
                </div>
              </div>
            )}
            {photo && (
              <div className="agent-photo-preview">
                <Image unoptimized src={photo.dataUrl} alt="" width={44} height={44} className="size-11 rounded-lg object-cover" />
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
              <label className="agent-photo-btn" title="发图匹配">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
                </svg>
                <span className="sr-only">上传照片匹配</span>
                <input ref={fileInput} type="file" className="sr-only" accept={supportedPhotos.join(",")}
                  disabled={Boolean(waiting) || photoBusy} onChange={event => void pickPhoto(event.target.files?.[0])} />
              </label>
              <input ref={input} className="campus-control" aria-label="给小智发消息" value={text}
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
                    ? "继续提问，或补充新线索重新匹配"
                    : isFound ? "描述捡到的物品，或直接向我提问" : "描述丢了什么，或问我任何平台问题"}
                maxLength={500} enterKeyHint="send" />
              <button className="campus-button ai-button" type="submit" disabled={Boolean(waiting) || photoBusy || (!text.trim() && !photo)}>发送</button>
            </div>
            {!conversation?.started && Boolean(details.item) && (
              <div className="flex flex-wrap items-center gap-2">
                <button className="agent-start" type="button" disabled={Boolean(waiting)}
                  onClick={() => void send(isFound ? "帮我查失主" : "开始找")}>
                  ✦ {isFound ? "就这些，立即查失主 →" : "就这些，立即帮我找 →"}
                </button>
                {publishHref && (
                  <Link href={publishHref} className="text-xs font-semibold text-campus-brand hover:underline px-1">
                    {isFound ? "直接去发布招领" : "直接去发布寻物"}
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
