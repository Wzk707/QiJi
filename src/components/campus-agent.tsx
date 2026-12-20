"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { campusApi, CampusApiError, getErrorMessage } from "@/lib/api-client";
import { AGENT_FIELDS, type AgentDraft, type AgentTask } from "@/types/agent";
import { MatchCards } from "./match-results";

interface Turn { question: string; answer: string }
interface Conversation {
  id: string;
  draft: AgentDraft;
  turns: Turn[];
  started?: boolean;
}
interface History { activeId?: string; conversations: Conversation[] }

const storageKey = "campus:agent-conversations";
const storageEvent = "campus:agent-conversations-changed";
const emptyHistory = "{}";
const emptyDraft: AgentDraft = { details: {}, asked: [] };
const labels = { item: "物品", features: "特征", place: "地点", time: "时间" };
const starters = [
  "我昨天在图书馆丢了把黑色折叠伞",
  "午饭后在渭庄食堂掉了白色蓝牙耳机",
  "下课在弘文楼遗失了深蓝色校园卡套",
];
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

function readHistory(raw: string): History {
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value?.conversations)) return value;
  } catch { /* Recover from invalid browser storage. */ }
  return { conversations: [] };
}

function saveHistory(history: History) {
  const raw = JSON.stringify(history);
  try { localStorage.setItem(storageKey, raw); }
  catch { memoryHistory = raw; }
  window.dispatchEvent(new Event(storageEvent));
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function CampusAgent() {
  const history = readHistory(useSyncExternalStore(subscribe, snapshot, () => emptyHistory));
  const conversation = history.conversations.find(item => item.id === history.activeId);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState("");
  const [error, setError] = useState("");
  const [monitorError, setMonitorError] = useState("");
  const [task, setTask] = useState<AgentTask>();
  const inFlight = useRef(false);
  const log = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const activeTaskId = conversation?.started ? conversation.id : undefined;
  const views = task?.id === activeTaskId ? task : undefined;
  const turns = conversation?.turns ?? [];
  const details = conversation?.draft.details ?? emptyDraft.details;
  const filledCount = AGENT_FIELDS.filter(field => Boolean(details[field])).length;

  useEffect(() => {
    if (!activeTaskId) return;
    const controller = new AbortController();
    let checking = false;
    let missing = false;
    async function refresh() {
      if (!activeTaskId || checking || missing || document.hidden) return;
      checking = true;
      try {
        const state = await campusApi.agentTask(activeTaskId, controller.signal);
        if (!controller.signal.aborted) {
          setTask(state);
          setMonitorError("");
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        missing = error instanceof CampusApiError && error.status === 404;
        setMonitorError(missing ? "这条寻物任务已失效，可以新建一条。" : "暂时无法检查新招领，连接恢复后会继续。");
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
  }, [activeTaskId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [conversation?.id, turns.length, waiting, views?.initial.length, views?.updates.length]);

  function select(id?: string) {
    setText("");
    setError("");
    setMonitorError("");
    saveHistory({ ...readHistory(snapshot()), activeId: id });
  }

  async function send(message: string) {
    if (!message || inFlight.current || conversation?.started) return;
    inFlight.current = true;
    const current = conversation ?? { id: newId(), turns: [], draft: emptyDraft };
    // Record the conversation ID before sending so retries reuse the same task.
    const latest = readHistory(snapshot());
    if (!conversation) saveHistory({ activeId: current.id, conversations: [...latest.conversations, current] });
    setError("");
    setText("");
    setWaiting(message);
    try {
      const result = await campusApi.agentTurn(current.id, current.draft, message);
      const updated = {
        ...current, draft: result.draft, started: Boolean(result.task),
        turns: [...current.turns, { question: message, answer: result.reply }],
      };
      const history = readHistory(snapshot());
      saveHistory({ ...history, conversations: history.conversations.map(item => item.id === current.id ? updated : item) });
      if (result.task) setTask(result.task);
    } catch (error) {
      setError(getErrorMessage(error));
      setText(message);
    } finally {
      inFlight.current = false;
      setWaiting("");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(text.trim());
  }

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width agent-page">
      <header className="agent-heading">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="ai-chip">✦ AI 对话式寻物</span>
          <span className="text-xs text-campus-muted">一次一问 · 持续盯新招领</span>
        </div>
        <h1 className="mt-1.5">小智寻物助手</h1>
        <p>说说你丢了什么，小智逐项梳理线索并在校园招领库里持续帮你找。</p>
      </header>
      <div className="agent-layout">
        <aside className="campus-panel agent-notes" aria-labelledby="agent-notes-title">
          <div className="flex items-center justify-between gap-2">
            <h2 id="agent-notes-title">已记录信息</h2>
            <span className="text-xs font-bold text-campus-ai">
              {filledCount} / {AGENT_FIELDS.length}
            </span>
          </div>
          <div className="agent-notes-bar" aria-hidden="true">
            <i style={{ width: `${(filledCount / AGENT_FIELDS.length) * 100}%` }} />
          </div>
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
          {history.conversations.some(item => item.started) || conversation?.turns.length ? (
            <div className="agent-history">
              <button type="button" className="campus-button campus-button--secondary" disabled={Boolean(waiting)}
                onClick={() => { select(); input.current?.focus(); }}>再找一件</button>
              <label>
                <span className="sr-only">切换寻物对话</span>
                <select className="campus-control" value={conversation?.id ?? ""} disabled={Boolean(waiting)}
                  onChange={event => select(event.target.value || undefined)}>
                  <option value="">新对话</option>
                  {history.conversations.map((item, index) => (
                    <option key={item.id} value={item.id}>{index + 1} · {item.draft.details.item ?? "未完成的寻物对话"}</option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </aside>
        <section className="campus-panel agent-chat" aria-label="寻物对话">
          <div className="agent-chat-bar">
            <span className="inline-flex items-center gap-2 font-semibold text-campus-ink">
              <span className="agent-live-dot" aria-hidden="true" />
              小智在线 · 跨模态语义寻物
            </span>
            <span className="text-xs text-campus-ai">
              {conversation?.started ? "持续监控中" : "一次一问 · 精准梳理"}
            </span>
          </div>
          <ol ref={log} className="agent-log" role="log" aria-label="对话消息">
            <li className="agent-row">
              <span className="agent-avatar" aria-hidden="true">✦</span>
              <p className="agent-bubble"><span className="sr-only">小智</span>你好，我是小智。你丢了什么？记得的颜色、地点或时间都可以一起告诉我。</p>
            </li>
            {!turns.length && !waiting && !conversation?.started && (
              <li className="agent-starters" aria-label="快捷寻物示例">
                <p className="text-xs font-semibold text-campus-muted">点一句快速开始演示：</p>
                {starters.map(sample => (
                  <button key={sample} type="button" className="agent-starter-btn"
                    onClick={() => void send(sample)}>
                    <span>{sample}</span>
                    <span className="shrink-0 text-xs font-bold text-campus-ai" aria-hidden="true">发送 →</span>
                  </button>
                ))}
              </li>
            )}
            {turns.map((turn, index) => (
              <li className="agent-exchange" key={index}>
                <p className="agent-bubble agent-user"><span className="sr-only">你</span>{turn.question}</p>
                <div className="agent-row">
                  <span className="agent-avatar" aria-hidden="true">✦</span>
                  <p className="agent-bubble"><span className="sr-only">小智</span>{turn.answer}</p>
                </div>
              </li>
            ))}
            {views?.initial.length ? (
              <li className="agent-matches"><MatchCards matches={views.initial} /></li>
            ) : null}
            {views?.updates.map(match => (
              <li key={match.item.id} className="agent-matches">
                <div className="agent-row mb-2.5">
                  <span className="agent-avatar" aria-hidden="true">✦</span>
                  <p className="agent-bubble">有新的招领和你的寻物任务匹配，来看看是不是这件。</p>
                </div>
                <MatchCards matches={[match]} />
              </li>
            ))}
            {waiting && (
              <li className="agent-exchange">
                <p className="agent-bubble agent-user">{waiting}</p>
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
            {error && <p className="text-red-800" role="alert">{error}</p>}
            {monitorError && <p className="text-campus-muted" role="status">{monitorError}</p>}
            {conversation?.started ? (
              <p className="agent-task-status" role="status">{monitorError ? "暂时无法检查新招领" : "寻物任务进行中 · 有新匹配会出现在这里"}</p>
            ) : (
              <>
                {!turns.length && !waiting && <button className="ai-example" type="button"
                  onClick={() => { setText("我昨天在图书馆丢了把黑伞"); input.current?.focus(); }}>试试 · 我昨天在图书馆丢了把黑伞</button>}
                <div className="agent-input-row">
                  <input ref={input} className="campus-control" aria-label="给小智发消息" value={text}
                    onChange={event => setText(event.target.value)} readOnly={Boolean(waiting)}
                    placeholder="告诉小智你记得的线索" maxLength={500} enterKeyHint="send" />
                  <button className="campus-button ai-button" type="submit" disabled={Boolean(waiting) || !text.trim()}>发送</button>
                </div>
                {Boolean(details.item) && (
                  <button className="agent-start" type="button" disabled={Boolean(waiting)}
                    onClick={() => void send("开始找")}>
                    ✦ 就这些，立即帮我找 →
                  </button>
                )}
              </>
            )}
          </form>
        </section>
      </div>
    </main>
  );
}
