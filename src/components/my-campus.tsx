"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import type { AdminDiagnostics, DemoRole, HealthStatus, PostType, PublicItem } from "@/types/api";
import type { ClaimReviewEntry, FinderInput, MyCampus } from "@/types/claim";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate, ItemRow, ItemStatusBadge, itemTypeLabels } from "./item-card";
import { ItemThumb } from "./item-thumb";
import { ErrorBanner } from "./ui/primitives";
import { readAgentWatchTasks } from "./campus-agent";

const roleTitles: Record<DemoRole, string> = {
  loser: "我的",
  finder: "我的",
  admin: "管理台",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "item.create": "发布车辆动态",
  "item.delete": "下架车辆记录",
  "item.resolve": "标记车辆已找回",
  "claim.submit": "提交车辆认领",
  "claim.reply": "回复认领追问",
  "claim.contact": "更新私密联系方式",
  "claim.note": "发送交接留言",
  "claim.received": "车主确认找回",
  "claim.finder_approve": "通过认领申请",
  "claim.finder_reject": "拒绝认领申请",
  "claim.finder_ask": "发起特征追问",
  "claim.finder_handed": "上报人确认交接",
};

const AUDIT_ROLE_LABELS: Record<string, string> = {
  loser: "学生",
  finder: "学生",
  admin: "管理员",
};

const reviewPhaseLabel: Record<ClaimReviewEntry["phase"], string> = {
  follow_up: "待回复",
  pending: "待复核",
  approved: "待交接",
  rejected: "未通过",
  resolved: "已完成交接",
};

export function MyCampusPage({ demoMode = true }: { demoMode?: boolean }) {
  const role = useDemoRole();
  const effectiveRole: DemoRole = !demoMode && role === "admin" ? "loser" : role;
  return <MyCampusView key={effectiveRole} role={effectiveRole} demoMode={demoMode} />;
}

function MyCampusView({ role, demoMode }: { role: DemoRole; demoMode: boolean }) {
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
  const [postError, setPostError] = useState("");
  const [postNotice, setPostNotice] = useState("");
  const [reviewDraft, setReviewDraft] = useState<{ id: string; question: string }>();
  const [rejectDraft, setRejectDraft] = useState<{ id: string; reason: string }>();
  const [confirmApproveId, setConfirmApproveId] = useState<string>();
  const [contactDraft, setContactDraft] = useState<{ id: string; value: string }>();
  const [busyId, setBusyId] = useState<string>();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const pausingPoll = useRef(false);
  useEffect(() => {
    pausingPoll.current = Boolean(confirmDeleteId || confirmApproveId || rejectDraft || reviewDraft || contactDraft);
  }, [confirmDeleteId, confirmApproveId, rejectDraft, reviewDraft, contactDraft]);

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
        window.dispatchEvent(new CustomEvent("campus:me-data", { detail: { role, data: value } }));
        if (role === "admin") {
          setHealth(healthData?.ok ? healthData.data : undefined);
          setDiagnostics(diagData);
          setHealthFailed(Boolean(healthData && !healthData.ok));
          if (allItems) setAdminItems(allItems);
        }
        setTasks(role === "admin" ? [] : readAgentWatchTasks());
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

  async function handleReview(claimId: string, action: FinderInput) {
    if (busyId || role === "admin") return;
    setBusyId(claimId);
    setActionError("");
    try {
      await campusApi.reviewClaim(claimId, action, role);
      setReviewDraft(undefined);
      setRejectDraft(undefined);
      setConfirmApproveId(undefined);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleUpdateContact(itemId: string, contact: string) {
    if (busyId) return;
    setBusyId(itemId);
    setPostError("");
    setPostNotice("");
    try {
      await campusApi.updateFinderContact(itemId, contact);
      setContactDraft(undefined);
      setPostNotice("私密联系方式已更新。");
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setPostError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleResolveLost(itemId: string) {
    if (busyId) return;
    setBusyId(itemId);
    setPostError("");
    setPostNotice("");
    try {
      await campusApi.resolveLostItem(itemId, role);
      setConfirmDeleteId(undefined);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setPostError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleDelete(itemId: string) {
    if (busyId) return;
    setBusyId(itemId);
    setPostError("");
    setPostNotice("");
    try {
      await campusApi.deleteItem(itemId, role);
      setConfirmDeleteId(undefined);
      window.dispatchEvent(new Event("campus:me-updated"));
      setRefresh((value) => value + 1);
    } catch (err) {
      setPostError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  const pendingCount = data?.reviews.filter((entry) => entry.phase === "pending" || (entry.phase === "approved" && !entry.finderConfirmed)).length ?? 0;

  return (
    <main id="campus-content" tabIndex={-1}>
      {/* Deep Maritime Navy Profile Header Band with Discreet Role Switcher */}
      <section className="navy-band pt-2 pb-5 sm:pt-3 sm:pb-6" aria-label="账户与视角">
        <div className="campus-width flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">{roleTitles[role]}</h1>
            <p className="mt-0.5 text-xs text-white/65">PTU 校园自行车管理</p>
          </div>
          <div className="flex items-center gap-2">
            {demoMode && (
              <div className="navy-role-pill">
                <label htmlFor="demo-role" className="text-[11px] font-medium text-white/75 pl-2 pr-1 hidden sm:inline">演示视角</label>
                <select
                  id="demo-role"
                  aria-label="切换视角"
                  className="navy-role-select"
                  value={role === "admin" ? "admin" : "loser"}
                  onChange={(event) => switchRole(event.target.value as DemoRole)}
                >
                  <option value="loser">学生视角</option>
                  <option value="admin">管理员视角</option>
                </select>
              </div>
            )}
            <button
              type="button"
              className="rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white/85 hover:bg-white/20"
              onClick={load}
            >
              刷新
            </button>
          </div>
        </div>
      </section>

      <div className="campus-width space-y-3.5 py-4 pb-10 sm:py-6">
        {error && <ErrorBanner message={error} onRetry={load} retryLabel="重试" />}

        {!data && !error && (
          <div className="campus-panel space-y-3 p-5" role="status" aria-label="正在加载记录">
            <div className="campus-skeleton h-5 w-28" />
            <div className="campus-skeleton h-4 w-2/3" />
            <div className="campus-skeleton h-4 w-1/2" />
          </div>
        )}

        {data && !error && (
          <>
            {/* Admin Health & Diagnostics */}
            {role === "admin" && (
              <section className="campus-panel p-4 sm:p-5" aria-labelledby="me-health-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 id="me-health-heading" className="text-[15px] font-bold text-campus-ink">系统运行状态</h2>
                    <span className={`health-pill ${health ? "health-pill--ok" : "health-pill--warn"}`}>
                      {health ? "运行正常" : healthFailed ? "自检不可用" : "检查中…"}
                    </span>
                  </div>
                  {health && (
                    <span className="text-xs font-semibold text-campus-brand tabular-nums">
                      检索索引 {health.embeddedCount}/{health.itemsCount}（{health.itemsCount ? Math.round((100 * health.embeddedCount) / health.itemsCount) : 0}%）
                    </span>
                  )}
                </div>
                {health && (
                  <>
                    <dl className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
                      <div className="health-item">
                        <dt>识图服务</dt>
                        <dd><span className={`health-pill ${health.zhipuConfigured ? "health-pill--ok" : "health-pill--warn"}`}>{health.zhipuConfigured ? "正常运行" : "离线降级"}</span></dd>
                      </div>
                      <div className="health-item">
                        <dt>车辆检索服务</dt>
                        <dd><span className={`health-pill ${health.dashscopeConfigured ? "health-pill--ok" : "health-pill--warn"}`}>{health.dashscopeConfigured ? "正常运行" : "关键词模式"}</span></dd>
                      </div>
                      <div className="health-item">
                        <dt>数据存储</dt>
                        <dd><span className={`health-pill ${health.storageMode === "file" ? "health-pill--ok" : "health-pill--warn"}`}>{health.storageMode === "file" ? "正常运行" : "内存模式"}</span></dd>
                      </div>
                    </dl>
                    {diagnostics && (
                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-campus-muted">
                          <span className="font-semibold text-campus-ink">治理入口与运行指标</span>
                          <div className="flex items-center gap-3">
                            <Link href="/stats" className="font-semibold text-campus-brand hover:underline">决策看板 ›</Link>
                            <Link href="/bikes" className="font-semibold text-campus-brand hover:underline">违停与僵尸车 ›</Link>
                          </div>
                        </div>
                        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <dt className="text-[11px] text-campus-muted">响应 P95</dt>
                            <dd className="mt-0.5 text-sm font-bold text-campus-navy tabular-nums">{diagnostics.telemetry.http.p95Ms} ms</dd>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <dt className="text-[11px] text-campus-muted">请求 / 5xx</dt>
                            <dd className="mt-0.5 text-sm font-bold text-campus-navy tabular-nums">{diagnostics.telemetry.http.totalRequests} / {diagnostics.telemetry.http.error5xx}</dd>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <dt className="text-[11px] text-campus-muted">模型调用成功</dt>
                            <dd className="mt-0.5 text-sm font-bold text-campus-brand tabular-nums">
                              {diagnostics.telemetry.ai.zhipu.success + diagnostics.telemetry.ai.dashscope.success} 次
                            </dd>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <dt className="text-[11px] text-campus-muted">异步补偿任务</dt>
                            <dd className="mt-0.5 text-sm font-bold text-campus-navy tabular-nums">
                              待处理 {diagnostics.jobs.pending} · 失败 {diagnostics.jobs.failed}
                            </dd>
                          </div>
                        </dl>
                        {diagnostics.recentAudits.length > 0 && (
                          <div className="overflow-hidden rounded-lg border border-campus-line">
                            <ul className="divide-y divide-slate-100">
                              {diagnostics.recentAudits.slice(0, 6).map((entry) => (
                                <li key={entry.id} className="audit-table-row">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <strong className="truncate font-semibold text-campus-ink">{AUDIT_ACTION_LABELS[entry.action] ?? entry.action}</strong>
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{AUDIT_ROLE_LABELS[entry.actorRole] ?? entry.actorRole}</span>
                                  </div>
                                  <span className="arch-mono hidden text-[11px] text-slate-400 sm:inline">{entry.requestId.slice(0, 12)}</span>
                                  <span className="text-right text-[11px] text-slate-400 tabular-nums">{formatCampusDate(entry.createdAt)}</span>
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

            {/* Student Reviews & Handoff (unified for both loser & finder student sessions) */}
            {role !== "admin" && <Link href="/agent?service=progress" className="campus-panel block p-4 text-sm font-semibold text-campus-brand">我的违停上报进度 ›</Link>}
            {role !== "admin" && data.reviews.length > 0 && (
              <section className="campus-panel p-4 sm:p-5" aria-labelledby="me-reviews-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="me-reviews-heading" className="text-xs font-semibold text-campus-brand">
                    认领复核与交接{pendingCount > 0 ? `（${pendingCount} 待处理）` : ""}
                  </h2>
                </div>
                {actionError && <p role="alert" className="mt-2 text-xs text-red-800">{actionError}</p>}
                {data.reviews.length > 0 ? (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {data.reviews.map((entry) => {
                      const working = busyId === entry.id;
                      return (
                        <li key={entry.id} className="space-y-2.5 py-3 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <ItemThumb src={entry.item.imageUrl} alt={entry.item.title} category={entry.item.category} size="card" />
                              <div className="min-w-0">
                                <Link href={itemHref(entry.item.id)} className="block truncate text-sm font-semibold text-campus-ink hover:text-campus-brand">
                                  {entry.item.title}
                                </Link>
                                <span className="text-xs text-campus-muted">
                                  {reviewPhaseLabel[entry.phase]}
                                  {entry.rejectionReason ? ` · ${entry.rejectionReason}` : ""}
                                </span>
                              </div>
                            </div>
                            <ItemStatusBadge status={entry.item.status} type={entry.item.type} />
                          </div>
                          {entry.evidence && (
                            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 wrap-break-word">
                              <span className="font-semibold text-campus-muted">车主线索：</span>{entry.evidence}
                            </p>
                          )}
                          {entry.note && (
                            <p className="rounded-lg bg-campus-soft px-3 py-2 text-xs text-campus-navy wrap-break-word">
                              <span className="font-semibold">交接留言：</span>{entry.note}
                            </p>
                          )}
                          {(entry.phase === "pending" || entry.phase === "follow_up") && (
                            <div className="space-y-2 border-y border-campus-line py-2 text-xs wrap-break-word">
                              {entry.verificationDetails?.length ? <p><strong>我的验证细节：</strong>{entry.verificationDetails.join("；")}</p> : null}
                              {entry.brief && (
                                <>
                                  {entry.brief.summary.trim() !== (entry.evidence ?? "").trim() && (
                                    <p><strong>整理结果：</strong>{entry.brief.summary}</p>
                                  )}
                                  <p><strong>与公开信息重合：</strong>{entry.brief.publicMatches.join("、") || "未发现直接重合"}</p>
                                  {entry.brief.suggestions.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                      {entry.brief.suggestions.map(question => (
                                        <button key={question} type="button"
                                          className="inline-flex min-h-8 items-center rounded-lg border border-campus-brand/20 bg-campus-soft/75 px-2.5 py-1.5 text-left text-xs font-medium text-campus-brand transition-colors hover:bg-campus-soft disabled:opacity-50"
                                          onClick={() => setReviewDraft({ id: entry.id, question })} disabled={working || Boolean(entry.rounds?.at(-1) && !entry.rounds.at(-1)?.reply)}>
                                          追问：{question}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </>
                              )}
                              {entry.rounds?.map(round => (
                                <div key={round.id}>
                                  <p><strong>追问：</strong>{round.question}</p>
                                  <p><strong>车主回复：</strong>{round.reply || "待回复"}</p>
                                </div>
                              ))}
                              {entry.needsContact && <p>等待车主补充私密联系方式。</p>}
                              {reviewDraft?.id === entry.id && (
                                <form className="space-y-2" onSubmit={event => {
                                  event.preventDefault();
                                  void handleReview(entry.id, { action: "ask", question: reviewDraft.question.trim() });
                                }}>
                                  <label className="grid gap-1">追问问题
                                    <textarea className="campus-control" required maxLength={240} value={reviewDraft.question}
                                      onChange={event => setReviewDraft({ id: entry.id, question: event.target.value })} />
                                  </label>
                                  <button className="campus-button" disabled={working || !reviewDraft.question.trim()}>发送追问</button>
                                  <button type="button" className="ml-2" onClick={() => setReviewDraft(undefined)}>取消</button>
                                </form>
                              )}
                            </div>
                          )}
                          {(entry.phase === "pending" || entry.phase === "follow_up") && (
                            <div className="space-y-2">
                              {confirmApproveId === entry.id ? (
                                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs">
                                  <span className="font-medium text-campus-navy">确认通过并交换双方联系方式？</span>
                                  <button type="button" className="campus-button campus-button--primary-blue min-h-8 px-3 text-xs" disabled={working}
                                    onClick={() => void handleReview(entry.id, { action: "approve" })}>
                                    {working ? "处理中…" : "确认通过"}
                                  </button>
                                  <button type="button" className="campus-button campus-button--secondary min-h-8 px-3 text-xs" disabled={working}
                                    onClick={() => setConfirmApproveId(undefined)}>
                                    取消
                                  </button>
                                </div>
                              ) : rejectDraft?.id === entry.id ? (
                                <form className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs" onSubmit={event => {
                                  event.preventDefault();
                                  void handleReview(entry.id, { action: "reject", reason: rejectDraft.reason.trim() || undefined });
                                }}>
                                  <label className="grid gap-1 font-medium text-amber-950">
                                    拒绝理由（选填，请勿包含验证答案或联系方式）
                                    <input className="campus-control bg-white text-xs" maxLength={120} placeholder="如：特征描述不符，可补充细节后重提"
                                      value={rejectDraft.reason}
                                      onChange={event => setRejectDraft({ id: entry.id, reason: event.target.value })}
                                      disabled={working} />
                                  </label>
                                  <div className="flex flex-wrap gap-2">
                                    <button type="submit" className="campus-button min-h-8 bg-red-700 px-3 text-xs text-white hover:bg-red-800" disabled={working}>
                                      {working ? "处理中…" : "确认拒绝"}
                                    </button>
                                    <button type="button" className="campus-button campus-button--secondary min-h-8 px-3 text-xs" disabled={working}
                                      onClick={() => setRejectDraft(undefined)}>
                                      取消
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                                  <button type="button" className="campus-button campus-button--primary-blue col-span-2 min-h-9 px-3.5 text-xs sm:col-span-1" disabled={working || entry.needsContact || Boolean(entry.rounds?.at(-1) && !entry.rounds.at(-1)?.reply)}
                                    onClick={() => { setReviewDraft(undefined); setRejectDraft(undefined); setConfirmApproveId(entry.id); }}>
                                    {working ? "处理中…" : "通过并解锁联系方式"}
                                  </button>
                                  <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" disabled={working || Boolean(entry.rounds?.at(-1) && !entry.rounds.at(-1)?.reply)}
                                    onClick={() => { setConfirmApproveId(undefined); setRejectDraft(undefined); setReviewDraft({ id: entry.id, question: "" }); }}>
                                    追问
                                  </button>
                                  <button type="button" className="campus-button campus-button--danger-soft min-h-9 px-3.5 text-xs" disabled={working}
                                    onClick={() => { setReviewDraft(undefined); setConfirmApproveId(undefined); setRejectDraft({ id: entry.id, reason: "" }); }}>
                                    拒绝
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                          {entry.contactInfo && <p className="text-sm wrap-break-word">车主联系方式：{entry.contactInfo}</p>}
                          {entry.phase === "approved" && (
                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex flex-wrap gap-1.5 text-xs">
                                <span className={`handoff-pill ${entry.claimantConfirmed ? "handoff-pill--done" : ""}`}>
                                  {entry.claimantConfirmed ? "车主已确认" : "待车主确认"}
                                </span>
                                <span className={`handoff-pill ${entry.finderConfirmed ? "handoff-pill--done" : ""}`}>
                                  {entry.finderConfirmed ? "上报人已确认" : "待上报人确认"}
                                </span>
                              </div>
                              {!entry.finderConfirmed ? (
                                <button type="button" className="campus-button min-h-9 px-3.5 text-xs" disabled={working}
                                  onClick={() => void handleReview(entry.id, { action: "handed" })}>
                                  {working ? "处理中…" : "确认已交接"}
                                </button>
                              ) : !entry.claimantConfirmed ? (
                                <button type="button" className="text-xs font-semibold text-campus-brand hover:underline"
                                  onClick={() => { switchRole("loser"); router.push(itemHref(entry.item.id)); }}>
                                  切换车主确认收到 ›
                                </button>
                              ) : null}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-campus-muted">暂无待处理申请。</p>
                )}
              </section>
            )}

            {/* Loser Pending Claims / Handoff */}
            {role === "loser" && (
              <section className="campus-panel p-4 sm:p-5" aria-labelledby="me-claims-heading">
                <h2 id="me-claims-heading" className="text-xs font-semibold text-campus-brand">
                  {data.myClaims.some((entry) => entry.phase === "approved" && !entry.claimantConfirmed) ? "待确认交接" : "认领与交接"}
                </h2>
                {actionError && <p role="alert" className="mt-2 text-xs text-red-800">{actionError}</p>}
                {data.myClaims.length > 0 ? (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {data.myClaims.map((entry) => (
                      <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <ItemThumb src={entry.item.imageUrl} alt={entry.item.title} category={entry.item.category} size="card" />
                          <div className="min-w-0">
                            <Link href={itemHref(entry.item.id)} className="block truncate text-sm font-semibold text-campus-ink hover:text-campus-brand">
                              {entry.item.title}
                            </Link>
                            <p className="text-xs text-campus-muted">
                              {reviewPhaseLabel[entry.phase]}
                              {entry.rejectionReason ? ` · ${entry.rejectionReason}` : ""}
                              {entry.phase === "approved" && entry.claimantConfirmed && " · 待上报人确认"}
                            </p>
                          </div>
                        </div>
                        <Link
                          href={itemHref(entry.item.id)}
                          className={entry.phase === "approved" && !entry.claimantConfirmed
                            ? "campus-button campus-button--primary-blue min-h-9 shrink-0 px-3 text-xs"
                            : "shrink-0 text-xs font-semibold text-campus-brand hover:underline"}
                        >
                          {entry.phase === "approved" && !entry.claimantConfirmed ? "查看交接" : "详情 ›"}
                        </Link>
                        {entry.phase === "follow_up" && <form key={entry.rounds?.at(-1)?.id} className="grid w-full basis-full gap-2 rounded-lg bg-slate-50/80 p-3" onSubmit={async event => {
                          event.preventDefault();
                          const form = event.currentTarget;
                          const round = entry.rounds?.at(-1);
                          if (!round || busyId) return;
                          setBusyId(entry.id); setActionError("");
                          try {
                            await campusApi.claim({ action: "reply", itemId: entry.item.id, roundId: round.id, reply: String(new FormData(form).get("reply") ?? "").trim() });
                            load(); window.dispatchEvent(new Event("campus:me-updated"));
                          } catch (error) { setActionError(getErrorMessage(error)); } finally { setBusyId(undefined); }
                        }}>
                          <label className="grid gap-1.5 text-xs font-medium text-campus-ink">
                            <span>上报人追问：{entry.rounds?.at(-1)?.question}</span>
                            <textarea className="campus-control w-full bg-white text-sm font-normal" rows={2} required maxLength={600} name="reply" placeholder="请补充说明车辆细节…" />
                          </label>
                          <button disabled={Boolean(busyId)} className="campus-button min-h-9 w-full text-xs sm:w-auto">
                            {busyId === entry.id ? "提交中…" : "提交回复"}
                          </button>
                        </form>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-campus-muted">暂无认领记录。</p>
                )}
              </section>
            )}

            {/* Admin All-Items Inspection */}
            {role === "admin" && (
              <section className="inset-group" aria-labelledby="me-admin-items-heading">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h2 id="me-admin-items-heading" className="text-xs font-semibold text-campus-muted">
                    全站车辆巡检{adminItems ? `（${adminItems.length}）` : ""}
                  </h2>
                  <Link href="/stats" className="text-xs font-semibold text-campus-brand hover:underline">数据看板 ›</Link>
                </div>
                {adminItems === undefined ? (
                  <p className="px-4 py-3 text-sm text-campus-muted">正在加载…</p>
                ) : adminItems.length > 0 ? (
                  <ul className="divide-y divide-slate-100">
                    {adminItems.slice(0, 12).map((entry) => (
                      <li key={entry.id} className="inset-row">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="type-text" data-type={entry.type}>{itemTypeLabels[entry.type]}</span>
                          <Link href={itemHref(entry.id)} className="truncate text-sm font-medium text-campus-ink hover:text-campus-brand">
                            {entry.title}
                          </Link>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <ItemStatusBadge status={entry.status} type={entry.type} />
                          <Link href={itemHref(entry.id)} className="text-xs font-semibold text-campus-brand hover:underline">查看 ›</Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-3 text-sm text-campus-muted">暂无车辆记录。</p>
                )}
              </section>
            )}

            {/* My Posts Grouped Block */}
            <section className="inset-group" aria-labelledby="me-posts-heading">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 id="me-posts-heading" className="text-xs font-semibold text-campus-muted">
                  我的发布（{data.posts.length}）
                </h2>
                <Link href="/publish" className="text-xs font-semibold text-campus-brand hover:underline">+ 发布</Link>
              </div>
              {postError && <p role="alert" className="px-4 pt-2 text-xs text-red-800">{postError}</p>}
              {postNotice && <p role="status" className="px-4 pt-2 text-xs font-medium text-campus-brand">{postNotice}</p>}
              {data.posts.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {data.posts.map((item) => {
                    const canDelete = !item.isDemo && item.status !== "resolved";
                    const canResolveLost = !item.isDemo && item.type === "lost" && item.status !== "resolved";
                    const canEditContact = role !== "admin" && !item.isDemo && item.type === "found" && ["open", "verifying"].includes(item.status);
                    const working = busyId === item.id;
                    const confirming = confirmDeleteId === item.id;
                    const editingContact = contactDraft?.id === item.id;
                    return (
                      <li key={item.id}>
                        <ItemRow item={item} />
                        {(canDelete || canResolveLost || canEditContact) && (
                          <div className="flex flex-wrap items-center justify-end gap-3 bg-slate-50/70 px-4 py-2 text-xs">
                            {confirming ? (
                              <>
                                <span className="font-medium text-red-700">确认下架？</span>
                                <button type="button" className="font-bold text-red-700 hover:underline" disabled={working}
                                  onClick={() => void handleDelete(item.id)}>
                                  {working ? "下架中…" : "确认"}
                                </button>
                                <button type="button" className="text-campus-muted hover:underline" disabled={working}
                                  onClick={() => setConfirmDeleteId(undefined)}>
                                  取消
                                </button>
                              </>
                            ) : editingContact ? (
                              <form className="flex w-full flex-wrap items-center gap-2" onSubmit={event => {
                                event.preventDefault();
                                const next = contactDraft.value.trim();
                                if (!next) return;
                                void handleUpdateContact(item.id, next);
                              }}>
                                <input
                                  aria-label="新的私密联系方式"
                                  className="campus-control min-w-0 flex-1 bg-white py-1.5 text-xs"
                                  type="text"
                                  autoComplete="off"
                                  maxLength={25}
                                  required
                                  placeholder="新的手机号或微信号"
                                  value={contactDraft.value}
                                  onChange={event => setContactDraft({ id: item.id, value: event.target.value })}
                                  disabled={working}
                                />
                                <button type="submit" className="font-semibold text-campus-brand hover:underline" disabled={working}>
                                  {working ? "保存中…" : "保存"}
                                </button>
                                <button type="button" className="text-campus-muted hover:underline" disabled={working}
                                  onClick={() => { setContactDraft(undefined); setPostError(""); }}>
                                  取消
                                </button>
                              </form>
                            ) : (
                              <>
                                {canEditContact && (
                                  <button type="button" className="font-semibold text-campus-brand hover:underline" disabled={working}
                                    onClick={() => { setConfirmDeleteId(undefined); setPostError(""); setPostNotice(""); setContactDraft({ id: item.id, value: "" }); }}>
                                    修改联系方式
                                  </button>
                                )}
                                {canResolveLost && (
                                  <button type="button" className="font-semibold text-campus-brand hover:underline" disabled={working}
                                    onClick={() => void handleResolveLost(item.id)}>
                                    {working ? "更新中…" : "标记已找回"}
                                  </button>
                                )}
                                {canDelete && (
                                  <button type="button" className="text-campus-muted hover:text-red-700" disabled={working}
                                    onClick={() => { setContactDraft(undefined); setConfirmDeleteId(item.id); }}>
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
              ) : (
                <p className="px-4 py-4 text-sm text-campus-muted">暂无发布记录</p>
              )}
            </section>

            {/* Watch Tasks */}
            {role !== "admin" && (["lost", "found"] as const).map(intent => {
              const entries = tasks.filter(task => task.intent === intent);
              return (
                <section key={intent} className="inset-group" aria-labelledby={`me-tasks-${intent}`}>
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 id={`me-tasks-${intent}`} className="text-xs font-semibold text-campus-muted">
                      {intent === "found" ? "无主车辆任务" : "寻车任务"}（{entries.length}）
                    </h2>
                    <Link href={{ pathname: "/agent", query: { intent } }} className="text-xs font-semibold text-campus-brand hover:underline">打开小智 ›</Link>
                  </div>
                  {entries.length ? (
                    <ul className="divide-y divide-slate-100">
                      {entries.map(task => (
                        <li key={task.id}>
                          <Link href={{ pathname: "/agent", query: { task: task.id } }} className="inset-row text-sm">
                            <span className="font-medium text-campus-ink">{task.title}</span>
                            <span className="text-xs text-campus-muted">留意中 ›</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="px-4 py-3 text-sm text-campus-muted">暂无任务</p>}
                </section>
              );
            })}

            {/* Notifications */}
            <section className="inset-group" aria-labelledby="me-notices-heading">
              <div className="border-b border-slate-100 px-4 py-3">
                <h2 id="me-notices-heading" className="text-xs font-semibold text-campus-muted">
                  {role === "admin" ? "异常预警" : "站内通知"}
                  {data.notifications.length > 0 ? `（${data.notifications.length}）` : ""}
                </h2>
              </div>
              {data.notifications.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {data.notifications.map((notice) => (
                    <li key={notice.id} className="inset-row items-start">
                      <div className="min-w-0 space-y-0.5">
                        <Link href={itemHref(notice.itemId)} className="block truncate text-sm font-medium text-campus-ink hover:text-campus-brand">
                          「{notice.title}」
                        </Link>
                        <p className="text-xs text-campus-muted">{notice.text}</p>
                      </div>
                      <time className="shrink-0 text-[11px] text-campus-muted tabular-nums" dateTime={notice.createdAt}>
                        {formatCampusDate(notice.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-4 text-sm text-campus-muted">暂无新通知</p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
