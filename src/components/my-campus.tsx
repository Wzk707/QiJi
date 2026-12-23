"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import type { AdminDiagnostics, DemoRole, HealthStatus, PostType, PublicItem } from "@/types/api";
import type { ClaimReviewEntry, FinderAction, MyCampus } from "@/types/claim";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate, ItemCard, ItemStatusBadge, itemTypeLabels } from "./item-card";
import { ErrorBanner, SectionHeader } from "./ui/primitives";
import { ProfilePanel } from "./profile-panel";

const roleTitles: Record<DemoRole, string> = {
  loser: "我的寻物与认领",
  finder: "我的招领与复核",
  admin: "管理台",
};

const POSTS_PREVIEW_COUNT = 3;

const reviewPhaseLabel: Record<ClaimReviewEntry["phase"], string> = {
  pending: "待人工复核",
  approved: "待双方交接",
  rejected: "未通过",
  resolved: "已完成交接",
};

export function MyCampusPage() {
  const role = useDemoRole();
  return <MyCampusView key={role} role={role} />;
}

function readTasks(targetIntent: PostType): Array<{ id: string; title: string; intent: PostType }> {
  try {
    const threads: Array<{ id?: unknown; started?: boolean; draft?: { intent?: unknown; details?: { item?: unknown } } }> =
      JSON.parse(localStorage.getItem("campus:agent-conversations") ?? "{}")?.conversations;
    if (!Array.isArray(threads)) return [];
    return threads.flatMap(thread => {
      if (!thread?.started || typeof thread.id !== "string" || typeof thread.draft?.details?.item !== "string") return [];
      const intent: PostType = thread.draft.intent === "found" ? "found" : "lost";
      return intent === targetIntent ? [{ id: thread.id, title: thread.draft.details.item, intent }] : [];
    });
  } catch { return []; }
}

function MyCampusView({ role }: { role: DemoRole }) {
  const router = useRouter();
  const switchRole = useSwitchDemoRole();
  const [data, setData] = useState<MyCampus>();
  const [health, setHealth] = useState<HealthStatus>();
  const [diagnostics, setDiagnostics] = useState<AdminDiagnostics>();
  const [healthFailed, setHealthFailed] = useState(false);
  const [adminItems, setAdminItems] = useState<PublicItem[]>();
  const [tasks, setTasks] = useState<Array<{ id: string; title: string; intent: PostType }>>([]);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string>();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
  const [postsExpanded, setPostsExpanded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pausingPoll = useRef(false);
  useEffect(() => { pausingPoll.current = Boolean(confirmDeleteId); }, [confirmDeleteId]);

  const load = useCallback(() => {
    setError("");
    setHealthFailed(false);
    setRefresh((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function update() {
      if (loading || document.hidden || pausingPoll.current) return;
      loading = true;
      try {
        const [value, healthData, diagData, allItems] = await Promise.all([
          campusApi.me(role, controller.signal),
          role === "admin"
            ? campusApi.health(controller.signal).then((h) => ({ ok: true as const, data: h })).catch(() => ({ ok: false as const, data: undefined }))
            : Promise.resolve(undefined),
          role === "admin"
            ? campusApi.diagnostics(controller.signal).catch(() => undefined)
            : Promise.resolve(undefined),
          role === "admin"
            ? campusApi.items({}, controller.signal).then((res) => res.items).catch(() => undefined)
            : Promise.resolve(undefined),
        ]);
        if (controller.signal.aborted) return;
        setData(value);
        if (role === "admin") {
          setHealth(healthData?.ok ? healthData.data : undefined);
          setDiagnostics(diagData);
          setHealthFailed(Boolean(healthData && !healthData.ok));
          if (allItems) setAdminItems(allItems);
        }
        setTasks(role === "loser" ? readTasks("lost") : role === "finder" ? readTasks("found") : []);
        setError("");
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(error));
          setHealth(undefined);
        }
      } finally { loading = false; }
    }
    void update();
    const timer = window.setInterval(update, 5000);
    window.addEventListener("focus", update);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", update); };
  }, [role, refresh]);

  async function handleReview(claimId: string, action: FinderAction) {
    if (busyId || role !== "finder") return;
    setBusyId(claimId);
    setActionError("");
    try {
      await campusApi.reviewClaim(claimId, action);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleResolveLost(itemId: string) {
    if (busyId) return;
    setBusyId(itemId);
    setActionError("");
    try {
      await campusApi.resolveLostItem(itemId, role);
      setConfirmDeleteId(undefined);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleDelete(itemId: string) {
    if (busyId) return;
    setBusyId(itemId);
    setActionError("");
    try {
      await campusApi.deleteItem(itemId, role);
      setConfirmDeleteId(undefined);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  const title = roleTitles[role];
  const pendingCount = data?.reviews.filter((entry) => entry.phase === "pending" || (entry.phase === "approved" && !entry.finderConfirmed)).length ?? 0;
  const loserPendingCount = data?.myClaims.filter((entry) => entry.phase === "approved" && !entry.claimantConfirmed).length ?? 0;
  const visiblePosts = data ? (postsExpanded ? data.posts : data.posts.slice(0, POSTS_PREVIEW_COUNT)) : [];
  const hiddenPostsCount = data ? Math.max(0, data.posts.length - POSTS_PREVIEW_COUNT) : 0;

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-5 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="app-page-title">{title}</h1>
          <span className="inline-flex items-center rounded-full bg-campus-soft px-2.5 py-0.5 text-xs font-semibold text-campus-deep">
            {role === "loser" ? "失主" : role === "finder" ? "拾主" : "管理员"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {role === "finder" ? (
            <button type="button" className="me-points-badge" aria-label="拾主荣誉积分，点击刷新" title="点击刷新" onClick={load}>
              <span className="text-xs text-campus-muted">荣誉积分</span>
              <strong>{data?.points ?? 0}</strong>
            </button>
          ) : (
            <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" onClick={load}>
              刷新
            </button>
          )}
        </div>
      </header>

      {error && <ErrorBanner message={error} onRetry={load} retryLabel="重试" />}

      <ProfilePanel />

      {!data && !error && (
        <div className="space-y-4" role="status" aria-label="正在读取个人记录">
          <div className="me-summary-bar" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="me-stat-tile space-y-2">
                <div className="campus-skeleton h-3.5 w-16" />
                <div className="campus-skeleton h-7 w-10" />
              </div>
            ))}
          </div>
          <div className="campus-panel space-y-3 p-5 sm:p-6" aria-hidden="true">
            <div className="campus-skeleton h-6 w-28" />
            <div className="campus-skeleton h-4 w-2/3" />
            <div className="campus-skeleton h-4 w-1/2" />
          </div>
        </div>
      )}

      {data && !error && (
        <>
          <div className="me-summary-bar" aria-label="个人概览">
            <div className="me-stat-tile">
              <span>站内通知</span>
              <strong>{data.notifications.length}</strong>
            </div>
            {role === "loser" && (
              <>
                <div className="me-stat-tile">
                  <span>认领进度</span>
                  <strong>{data.myClaims.length}</strong>
                </div>
                <div className="me-stat-tile me-stat-tile--ai">
                  <span>✦ 小智寻物任务</span>
                  <strong>{tasks.length}</strong>
                </div>
              </>
            )}
            {role === "finder" && (
              <>
                <div className="me-stat-tile">
                  <span>待处理复核/交接</span>
                  <strong>{pendingCount}</strong>
                </div>
                <div className="me-stat-tile me-stat-tile--ai">
                  <span>✦ 拾主荣誉积分</span>
                  <strong>{data.points}</strong>
                </div>
              </>
            )}
            {role === "admin" && health && (
              <>
                <div className="me-stat-tile">
                  <span>全站物品</span>
                  <strong>{health.itemsCount}</strong>
                </div>
                <div className="me-stat-tile">
                  <span>待认领 / 已找回</span>
                  <strong>{health.openCount} / {health.resolvedCount}</strong>
                </div>
                <div className="me-stat-tile me-stat-tile--ai">
                  <span>✦ AI 检索索引</span>
                  <strong>{health.embeddedCount}/{health.itemsCount}</strong>
                </div>
              </>
            )}
            {role !== "admin" && (
              <div className="me-stat-tile">
                <span>{role === "finder" ? "管理招领" : "已发布记录"}</span>
                <strong>{data.posts.length}</strong>
              </div>
            )}
          </div>

          {role === "admin" && (
            <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-health-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="me-health-heading" className="text-lg font-bold sm:text-xl">系统运行状态</h2>
                  <span className={`health-pill ${health ? "health-pill--ok" : "health-pill--warn"}`}>
                    {health ? "运行正常" : healthFailed ? "自检暂不可用" : "检查中…"}
                  </span>
                </div>
                {health && (
                  <span className="text-xs font-semibold text-campus-ai">
                    AI 检索索引就绪 {health.itemsCount ? Math.round((100 * health.embeddedCount) / health.itemsCount) : 0}%
                  </span>
                )}
              </div>
              {health && (
                <>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-campus-ai-soft" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-campus-ai transition-[width] duration-300"
                      style={{ width: `${health.itemsCount ? Math.round((100 * health.embeddedCount) / health.itemsCount) : 0}%` }}
                    />
                  </div>
                  <dl className="mt-4 grid gap-2.5 sm:grid-cols-3">
                    <div className="health-item">
                      <dt>AI 识图服务</dt>
                      <dd>
                        <span className={`health-pill ${health.zhipuConfigured ? "health-pill--ok" : "health-pill--warn"}`}>
                          {health.zhipuConfigured ? "正常运行" : "基础模式"}
                        </span>
                      </dd>
                    </div>
                    <div className="health-item">
                      <dt>AI 智能匹配</dt>
                      <dd>
                        <span className={`health-pill ${health.dashscopeConfigured ? "health-pill--ok" : "health-pill--warn"}`}>
                          {health.dashscopeConfigured ? "正常运行" : "关键词模式"}
                        </span>
                      </dd>
                    </div>
                    <div className="health-item">
                      <dt>数据存储服务</dt>
                      <dd>
                        <span className={`health-pill ${health.storageMode === "file" ? "health-pill--ok" : "health-pill--warn"}`}>
                          {health.storageMode === "file" ? "正常运行" : "临时模式"}
                        </span>
                      </dd>
                    </div>
                  </dl>
                  {diagnostics && (
                    <div className="mt-4 space-y-3 border-t border-campus-line pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-campus-ink">运行指标与审计摘要</h3>
                        <span className="text-xs text-campus-muted">
                          存储模式：{diagnostics.storage.engine === "sqlite" ? "事务数据库（WAL）" : diagnostics.storage.engine === "json" ? "本地文件" : "内存模式"}
                          {diagnostics.storage.schemaVersion > 0 ? ` · 结构 v${diagnostics.storage.schemaVersion}` : ""}
                        </span>
                      </div>
                      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-xl border border-campus-line bg-campus-bg/60 p-3">
                          <dt className="text-xs text-campus-muted">接口响应 P95</dt>
                          <dd className="mt-1 text-base font-bold text-campus-ink">
                            {diagnostics.telemetry.http.p95Ms} ms
                          </dd>
                        </div>
                        <div className="rounded-xl border border-campus-line bg-campus-bg/60 p-3">
                          <dt className="text-xs text-campus-muted">累计请求 / 异常</dt>
                          <dd className="mt-1 text-base font-bold text-campus-ink">
                            {diagnostics.telemetry.http.totalRequests} / {diagnostics.telemetry.http.error5xx}
                          </dd>
                        </div>
                        <div className="rounded-xl border border-campus-line bg-campus-bg/60 p-3">
                          <dt className="text-xs text-campus-muted">AI 调用成功</dt>
                          <dd className="mt-1 text-base font-bold text-campus-ai">
                            {diagnostics.telemetry.ai.zhipu.success + diagnostics.telemetry.ai.dashscope.success} 次
                          </dd>
                        </div>
                        <div className="rounded-xl border border-campus-line bg-campus-bg/60 p-3">
                          <dt className="text-xs text-campus-muted">异步补偿任务</dt>
                          <dd className="mt-1 text-base font-bold text-campus-ink">
                            待处理 {diagnostics.jobs.pending} · 失败 {diagnostics.jobs.failed}
                          </dd>
                        </div>
                      </dl>
                      {diagnostics.recentAudits.length > 0 && (
                        <div className="overflow-hidden rounded-xl border border-campus-line bg-white">
                          <div className="flex items-center justify-between border-b border-campus-line bg-campus-bg/70 px-3.5 py-2">
                            <p className="text-xs font-semibold text-campus-ink">脱敏操作审计时间轴</p>
                            <span className="arch-mono text-[11px] text-campus-muted">X-Request-Id 全链路关联</span>
                          </div>
                          <ul className="divide-y divide-campus-line/60">
                            {diagnostics.recentAudits.slice(0, 8).map((entry) => (
                              <li key={entry.id} className="audit-table-row">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className={`size-1.5 shrink-0 rounded-full ${
                                      entry.outcome === "success" ? "bg-emerald-500" : entry.outcome === "denied" ? "bg-amber-500" : "bg-red-500"
                                    }`}
                                  />
                                  <strong className="truncate font-semibold text-campus-ink">{entry.action}</strong>
                                  <span className="rounded-md bg-campus-bg px-1.5 py-0.5 text-[11px] font-medium text-campus-muted">
                                    {entry.actorRole}
                                  </span>
                                </div>
                                <span className="arch-mono hidden text-[11px] text-campus-muted sm:inline">
                                  {entry.requestId.slice(0, 12)}
                                </span>
                                <span className="text-right text-[11px] text-campus-muted tabular-nums">
                                  {formatCampusDate(entry.createdAt)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {role === "finder" && (
            <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-reviews-heading">
              <SectionHeader
                id="me-reviews-heading"
                title="认领复核与交接"
                badge={pendingCount > 0 ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {pendingCount} 待处理
                  </span>
                ) : undefined}
              />
              {actionError && <p role="alert" className="mt-3 text-sm text-red-800">{actionError}</p>}
              {data.reviews.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {data.reviews.map((entry) => {
                    const working = busyId === entry.id;
                    return (
                      <li key={entry.id} className="rounded-2xl border border-campus-line bg-campus-bg/60 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link href={itemHref(entry.item.id)} className="font-bold hover:text-campus-brand hover:underline">
                              {entry.item.title}
                            </Link>
                            <ItemStatusBadge status={entry.item.status} type={entry.item.type} />
                          </div>
                          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-campus-muted border border-campus-line">
                            {reviewPhaseLabel[entry.phase]}
                          </span>
                        </div>
                        {entry.evidence && (
                          <div className="rounded-xl bg-white p-3 text-sm border border-campus-line/80">
                            <p className="text-xs font-semibold text-campus-muted">失主补充线索</p>
                            <p className="mt-1 wrap-break-word">{entry.evidence}</p>
                          </div>
                        )}
                        {entry.note && (
                          <div className="rounded-xl bg-campus-soft/70 p-3 text-sm">
                            <p className="text-xs font-semibold text-campus-deep">失主交接留言</p>
                            <p className="mt-1 wrap-break-word">{entry.note}</p>
                          </div>
                        )}
                        {entry.phase === "pending" && (
                          <div className="flex flex-wrap gap-2.5 pt-1">
                            <button type="button" className="campus-button" disabled={working}
                              onClick={() => void handleReview(entry.id, "approve")}>
                              {working ? "处理中…" : "通过并解锁联系方式"}
                            </button>
                            <button type="button" className="campus-button campus-button--secondary" disabled={working}
                              onClick={() => void handleReview(entry.id, "reject")}>
                              特征不符，拒绝
                            </button>
                          </div>
                        )}
                        {entry.phase === "approved" && (
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div className="flex flex-wrap gap-2 text-xs">
                              <span className={`handoff-pill ${entry.claimantConfirmed ? "handoff-pill--done" : ""}`}>
                                {entry.claimantConfirmed ? "✓ 失主已确认收到" : "○ 等待失主确认"}
                              </span>
                              <span className={`handoff-pill ${entry.finderConfirmed ? "handoff-pill--done" : ""}`}>
                                {entry.finderConfirmed ? "✓ 拾主已确认交接" : "○ 等待拾主确认"}
                              </span>
                            </div>
                            {!entry.finderConfirmed ? (
                              <button type="button" className="campus-button" disabled={working}
                                onClick={() => void handleReview(entry.id, "handed")}>
                                {working ? "确认中…" : "确认已交接物品"}
                              </button>
                            ) : !entry.claimantConfirmed ? (
                              <button type="button" className="campus-button campus-button--secondary text-campus-ai border-[#d9cdf5]"
                                onClick={() => { switchRole("loser"); router.push(itemHref(entry.item.id)); }}>
                                切换至「失主」确认收货 →
                              </button>
                            ) : null}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-campus-muted">暂无待处理申请。</p>
              )}
            </section>
          )}

          {role === "loser" && (
            <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-claims-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="me-claims-heading" className="text-lg font-bold sm:text-xl">
                  我的认领进度
                  {loserPendingCount > 0 && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                      {loserPendingCount} 条待确认收货
                    </span>
                  )}
                </h2>
              </div>
              {data.myClaims.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {data.myClaims.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-campus-line bg-campus-bg/50 p-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={itemHref(entry.item.id)} className="font-bold hover:text-campus-brand hover:underline">
                            {entry.item.title}
                          </Link>
                          <ItemStatusBadge status={entry.item.status} type={entry.item.type} />
                        </div>
                        <p className="text-xs text-campus-muted">
                          {reviewPhaseLabel[entry.phase]}
                          {entry.phase === "approved" && !entry.claimantConfirmed && " · 点击查看联系方式并确认已收到"}
                          {entry.phase === "approved" && entry.claimantConfirmed && " · 已确认收货，等待拾主确认交接"}
                        </p>
                      </div>
                      <Link href={itemHref(entry.item.id)} className={entry.phase === "approved" && !entry.claimantConfirmed ? "campus-button" : "campus-button campus-button--secondary"}>
                        {entry.phase === "approved" && !entry.claimantConfirmed ? "去确认收货 →" : "查看详情 →"}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-campus-muted">暂无认领记录，去广场或找小智搜索可能属于你的物品吧。</p>
              )}
            </section>
          )}

          <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-notices-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="me-notices-heading" className="text-lg font-bold sm:text-xl">
                {role === "admin" ? "异常预警通知" : "站内通知"}
                {data.notifications.length > 0 && (
                  <span className="ml-2 rounded-full bg-campus-ai-soft px-2.5 py-0.5 text-xs font-semibold text-campus-ai">
                    {data.notifications.length}
                  </span>
                )}
              </h2>
            </div>
            {data.notifications.length > 0 ? (
              <ul className="mt-4 divide-y divide-campus-line">
                {data.notifications.map((notice) => (
                  <li key={notice.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold">
                        <Link href={itemHref(notice.itemId)} className="text-campus-brand hover:underline">
                          「{notice.title}」
                        </Link>
                      </p>
                      <p className="text-sm text-campus-muted">{notice.text}</p>
                    </div>
                    <time className="shrink-0 text-xs text-campus-muted" dateTime={notice.createdAt}>
                      {formatCampusDate(notice.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-campus-muted">暂无新通知。</p>
            )}
          </section>

          {(role === "loser" || role === "finder") && (
            <section className="campus-panel space-y-3 p-5" aria-labelledby="me-tasks-heading">
              <h2 id="me-tasks-heading" className="text-lg font-bold sm:text-xl">
                {role === "finder" ? "我的寻主监控任务" : "我的寻物监控任务"}
              </h2>
              {tasks.length ? <>
                <ul className="divide-y divide-campus-line">{tasks.map(task =>
                  <li key={task.id} className="py-2">{task.title} <span className="text-sm text-campus-muted">· {task.intent === "found" ? "寻主监控中" : "寻物监控中"}</span></li>)}</ul>
                <Link href="/agent" className="inline-block text-sm font-semibold text-campus-ai hover:underline">打开小智查看 →</Link>
              </> : <p className="text-sm text-campus-muted">暂无进行中的监控任务。</p>}
            </section>
          )}
          {role === "admin" && (
            <section className="campus-panel p-5 sm:p-6" aria-labelledby="me-admin-items-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="me-admin-items-heading" className="text-lg font-bold sm:text-xl">
                  全站物品巡检
                  {adminItems && (
                    <span className="ml-2 text-sm font-normal text-campus-muted">（共 {adminItems.length} 件）</span>
                  )}
                </h2>
                <Link href="/stats" className="text-xs font-semibold text-campus-brand hover:underline">
                  查看数据看板 →
                </Link>
              </div>
              {adminItems === undefined ? (
                <p className="mt-3 text-sm text-campus-muted">正在读取全站物品列表…</p>
              ) : adminItems.length > 0 ? (
                <ul className="mt-4 divide-y divide-campus-line">
                  {adminItems.slice(0, 12).map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="type-pill shrink-0" data-type={entry.type}>{itemTypeLabels[entry.type]}</span>
                        <Link href={itemHref(entry.id)} className="truncate text-sm font-semibold hover:text-campus-brand hover:underline">
                          {entry.title}
                        </Link>
                        {entry.isDemo && <span className="text-[11px] text-campus-muted">模拟</span>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <ItemStatusBadge status={entry.status} type={entry.type} />
                        <Link href={itemHref(entry.id)} className="text-xs font-semibold text-campus-brand hover:underline">
                          巡检 →
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-campus-muted">暂无全站物品记录。</p>
              )}
            </section>
          )}
          <section className="space-y-3" aria-labelledby="me-posts-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="me-posts-heading" className="text-lg font-bold sm:text-xl">
                我的发布
                <span className="ml-2 text-sm font-normal text-campus-muted">（共 {data.posts.length} 件）</span>
              </h2>
              <Link href="/publish" className="campus-button">发布新物品</Link>
            </div>
            {actionError && role !== "finder" && <p role="alert" className="text-sm text-red-800">{actionError}</p>}
            {data.posts.length > 0 ? (
              <>
                <ul id="me-posts-list" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visiblePosts.map((item) => {
                  const canDelete = !item.isDemo && item.status !== "resolved";
                  const canResolveLost = !item.isDemo && item.type === "lost" && item.status !== "resolved";
                  const working = busyId === item.id;
                  const confirming = confirmDeleteId === item.id;
                  return (
                    <li key={item.id} className="flex flex-col gap-1.5">
                      <ItemCard item={item} />
                      {(canDelete || canResolveLost) && (
                        <div className="me-delete-bar">
                          {confirming ? (
                            <>
                              <span className="text-xs font-medium text-red-800">确认下架此帖？</span>
                              <div className="flex items-center gap-2">
                                <button type="button" className="text-xs font-bold text-red-700 hover:underline" disabled={working}
                                  onClick={() => void handleDelete(item.id)}>
                                  {working ? "下架中…" : "确认下架"}
                                </button>
                                <button type="button" className="text-xs font-medium text-campus-muted hover:underline" disabled={working}
                                  onClick={() => setConfirmDeleteId(undefined)}>
                                  取消
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              {canResolveLost ? (
                                <button type="button" className="text-xs font-bold text-campus-brand hover:underline" disabled={working}
                                  onClick={() => void handleResolveLost(item.id)}>
                                  {working ? "更新中…" : "✓ 标记已找回"}
                                </button>
                              ) : <span />}
                              {canDelete && (
                                <button type="button" className="text-xs font-semibold text-campus-muted hover:text-red-700" disabled={working}
                                  onClick={() => setConfirmDeleteId(item.id)}>
                                  下架删除
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
                </ul>
                {data.posts.length > POSTS_PREVIEW_COUNT && (
                  <div className="flex justify-center pt-1">
                    <button type="button" className="campus-button campus-button--secondary min-h-9 px-4 text-xs"
                      aria-expanded={postsExpanded} aria-controls="me-posts-list"
                      onClick={() => setPostsExpanded((open) => !open)}>
                      {postsExpanded ? "收起 ▴" : `展开全部（还有 ${hiddenPostsCount} 件）▾`}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="campus-panel p-6 text-sm text-campus-muted">
                暂无发布记录。
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
