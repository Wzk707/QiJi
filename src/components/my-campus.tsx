"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { AdminDiagnostics, DemoRole, HealthStatus } from "@/types/api";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";
import { LatestMoves } from "./moves";

const roleTitles: Record<DemoRole, string> = {
  loser: "我的",
  finder: "我的",
  admin: "管理台",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "item.create": "发布车辆动态",
  "item.delete": "下架车辆记录",
};

const AUDIT_ROLE_LABELS: Record<string, string> = {
  loser: "学生",
  finder: "学生",
  admin: "管理员",
};
export function MyCampusPage({ demoMode = true }: { demoMode?: boolean }) {
  const role = useDemoRole();
  const effectiveRole: DemoRole = !demoMode && role === "admin" ? "loser" : role;
  return <MyCampusView key={effectiveRole} role={effectiveRole} demoMode={demoMode} />;
}

function MyCampusView({ role, demoMode }: { role: DemoRole; demoMode: boolean }) {
  const switchRole = useSwitchDemoRole();
  const [health, setHealth] = useState<HealthStatus>();
  const [diagnostics, setDiagnostics] = useState<AdminDiagnostics>();
  const [error,setError] = useState("");
  const [counts,setCounts] = useState<{bikeCount:number;pendingMoves:number;reportCount:number;alerts:import("@/types/service").ServiceRow[]}>();
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    const c = new AbortController();
    const signal = c.signal;
    async function loadData(){
      try {
        if(role==="admin"){
          const [h,d] = await Promise.all([campusApi.health(signal),campusApi.diagnostics(signal)]);
          if(!signal.aborted){setHealth(h);setDiagnostics(d);}
        }else{
          const data = await campusApi.me(role,signal);
          if(!signal.aborted)setCounts(data);
        }
        if(!signal.aborted)setError("");
      }catch(e){if(!signal.aborted)setError(getErrorMessage(e));}
    }
    void loadData();
    return ()=>c.abort();
  },[role,refresh]);
  const load = ()=>setRefresh(n=>n+1);

  return (
    <main id="campus-content" tabIndex={-1}>
      {/* Warm Editorial Profile Header Band with Discreet Role Switcher */}
      <section className="navy-band py-4 sm:py-5" aria-label="账户与视角">
        <div className="campus-width flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-campus-ink">{roleTitles[role]}</h1>
            <p className="mt-0.5 text-xs text-campus-muted">PTU 校园自行车管理</p>
          </div>
          <div className="flex items-center gap-2">
            {demoMode && (
              <div className="navy-role-pill">
                <label htmlFor="demo-role" className="text-[11px] font-medium text-campus-muted pl-1.5 pr-0.5 hidden sm:inline">演示视角</label>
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
              className="campus-button campus-button--secondary min-h-9 px-3 text-xs"
              onClick={load}
            >
              刷新
            </button>
          </div>
        </div>
      </section>
      <div className="campus-width space-y-4 py-5">
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        <div className="campus-panel divide-y divide-campus-line px-4 text-sm font-semibold">
          {(role==="admin"?[
            ["发布迁移公告","/moves?new=1"],["违停与僵尸车","/bikes"],["决策看板","/stats"],["今日简报","/agent"]
          ]:[
            ["我的车辆","/archive",counts?.bikeCount],["待响应挪车提醒","/archive",counts?.pendingMoves],
            ["我的违停上报进度","/agent?service=progress",counts?.reportCount],["查询车辆去向","/agent?service=lost"]
          ]).map(([label,href,count])=><Link key={label} href={String(href)} className="flex justify-between py-4">{label}<span className="text-campus-brand">{count} ›</span></Link>)}
        </div>
        {role==="admin"?<LatestMoves/>:<section className="campus-panel divide-y divide-campus-line px-4">
          <h2 className="py-3 font-bold">我的迁移提醒</h2>
          {counts?.alerts.map((a,i)=><Link key={i} href={a.href??"/archive"} className="block py-3 text-sm [overflow-wrap:anywhere]"><strong>{a.title}</strong><p>{a.detail}</p></Link>)}
          {counts&&!counts.alerts.length&&<Link className="block py-4 text-sm text-campus-brand" href="/moves">暂无个人提醒 · 查看全部公告 ›</Link>}
        </section>}
            {role === "admin" && (
              <section className="campus-panel p-4 sm:p-5" aria-labelledby="me-health-heading">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 id="me-health-heading" className="text-[15px] font-bold text-campus-ink">系统运行状态</h2>
                    <span className={`health-pill ${health ? "health-pill--ok" : "health-pill--warn"}`}>
                      {health ? "运行正常" : error ? "自检不可用" : "检查中…"}
                    </span>
                  </div>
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
                        <dd><span className={`health-pill ${health.dashscopeConfigured ? "health-pill--ok" : "health-pill--warn"}`}>{health.dashscopeConfigured ? "正常运行" : "人工核对"}</span></dd>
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
                              {diagnostics.recentAudits.filter(a=>!a.action.startsWith("claim.")).slice(0, 6).map((entry) => (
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
      </div>
    </main>
  );
}
