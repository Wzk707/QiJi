"use client";

import { governanceReport } from "@/lib/governance-report";


import { BikeScanner } from "./bike-scanner";
import Link from "next/link";
import type { PublicViolation, PublicZombie } from "@/types/bike";
import { LatestMoves } from "./moves";
import { useDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";



interface HomeWorkbenchProps {
  now: number;
  alertCount:number;
  demoMode?: boolean;
  myPendingMoveRequests: number;
  campusPendingMoveRequests: number;
  violations: PublicViolation[];
  zombies: PublicZombie[];
}

const VIOLATION_BADGE: Record<PublicViolation["status"], { label: string; cls: string }> = {
  pending: { label: "待处理", cls: "bg-campus-terra-soft text-campus-terra" },
  notified: { label: "已通知挪车", cls: "bg-campus-terra-soft text-campus-terra" },
  resolved: { label: "已结案", cls: "bg-campus-soft text-campus-brand" },
};

const ZOMBIE_BADGE: Record<PublicZombie["stage"], { label: string; cls: string }> = {
  reported: { label: "待核查", cls: "bg-campus-terra-soft/60 text-campus-muted" },
  public_notice: { label: "公示中", cls: "bg-campus-terra-soft text-campus-terra" },
  impounded: { label: "已暂存", cls: "bg-campus-soft text-campus-brand" },
  cleared: { label: "已清理", cls: "bg-campus-soft text-campus-brand" },
};

export function HomeWorkbench({
  demoMode = true,
  myPendingMoveRequests,
  campusPendingMoveRequests,
  now, alertCount,
  violations,
  zombies,
}: HomeWorkbenchProps) {
  const role = useDemoRole();
  const isAdmin = demoMode && role === "admin";

  const report = governanceReport(violations, now);
  const openViolations = report.open;
  const due = zombies.filter(z => z.stage === "public_notice" && z.noticeUntil && Date.parse(z.noticeUntil) <= now);
  const overdueIds = new Set(report.overdue.map(v => v.id));
  const activeZombies = zombies.filter((z) => z.stage !== "cleared");
  const visibleZombies = isAdmin ? activeZombies : zombies.filter(z => z.stage === "public_notice" || z.stage === "impounded");
  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-4 pb-12 sm:py-6">
      <>
      {/* Editorial Top Summary Bar (No Heavy Dark Slab) */}
      <section className="space-y-4" aria-label={isAdmin ? "治理概览" : "首页服务"}>
        {isAdmin && <div className="flex items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="campus-page-title">治理工作台</h1>
          </div>
        </div>}

        {isAdmin && <div className="campus-panel grid grid-cols-3 divide-x divide-campus-line py-4 text-center">
          {([
            ["待处理违停",violations.filter(v=>v.status==="pending").length,"/bikes?filter=pending"],
            ["超时未结",report.overdue.length,"/bikes?filter=overdue"],
            ["待核查僵尸车",zombies.filter(z=>z.stage==="reported").length,"/bikes?tab=zombies&filter=reported"],
          ] as const).map(([label,count,href])=><Link key={label} href={href} className="grid gap-1">
            <strong className={"text-2xl tabular-nums "+(count&&label==="超时未结"?"text-campus-danger":"text-campus-brand")}>{count}</strong>
            <span className="text-xs text-campus-muted">{label}</span>
          </Link>)}
        </div>}
      </section>

      {/* Subtle Context-Aware Notice Strip */}
      {!isAdmin && myPendingMoveRequests > 0 && (
        <Link
          href="/archive"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-terra-line bg-campus-terra-soft px-4 py-3 text-xs font-semibold text-campus-terra transition-colors hover:bg-campus-terra-line/40"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-campus-terra" aria-hidden="true" />
            <span className="min-w-0">{`你的名下有 ${myPendingMoveRequests} 条待响应挪车提醒`}</span>
          </span>
          <span className="shrink-0">去确认 ›</span>
        </Link>
      )}

      {isAdmin && (
        <Link
          href="/manage?view=fleet&filter=pending"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-line bg-campus-soft px-4 py-3 text-xs font-semibold text-campus-brand transition-colors hover:bg-campus-mist/30"
        >
          <span className="truncate">全校待响应挪车 {campusPendingMoveRequests} 条</span>
          <span className="shrink-0">查看车辆 ›</span>
        </Link>
      )}

      {!isAdmin&&alertCount>0&&<Link href="/me" className="block rounded-xl bg-campus-soft p-4 text-sm font-bold text-campus-brand">你有 {alertCount} 条迁移提醒 · 查看详情 ›</Link>}
      <section aria-label="核心服务">
        {isAdmin ? <div className="campus-panel grid grid-cols-2 overflow-hidden text-sm font-semibold sm:grid-cols-4">
          {[["处理违停","/bikes?filter=open"],["领取巡查","/manage?view=patrol"],["批量迁移","/moves?new=1"],["查车辆","/manage?view=fleet"]].map(([name,url])=>
            <Link key={url} href={url} className="flex min-h-14 items-center justify-between px-4 border-campus-line odd:border-r max-sm:nth-[-n+2]:border-b sm:not-last:border-r">{name}<span className="text-campus-brand">›</span></Link>)}
        </div> :
        <div className="campus-panel grid grid-cols-4 divide-x divide-campus-line overflow-hidden">
          <Link href="/archive" className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-panel-soft lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 10h7M8.5 14h4.5" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">车辆登记</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">二维码挪车贴纸</span>
            </span>
          </Link>

          <BikeScanner />

          <Link href="/bikes?report=1" className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-panel-soft lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">违停上报</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">上传现场照片</span>
            </span>
          </Link>

          <Link href="/bikes?tab=zombies" className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-panel-soft lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">僵尸车上报</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">公示与暂存</span>
            </span>
          </Link>
        </div>}
      </section>

      {!isAdmin && <LatestMoves action="find" />}
      {isAdmin && (
        <section className="campus-panel divide-y divide-campus-line px-4 text-sm">
          <h2 className="py-3 font-bold">待办跟进</h2>
          <Link href="/manage?view=patrol&mine=1" className="flex justify-between py-3">我的巡查<span className="text-campus-brand">查看任务 ›</span></Link>
          <Link href="/bikes?tab=zombies&filter=due" className="flex justify-between py-3">公示到期待复核<strong>{due.length} ›</strong></Link>
        </section>
      )}

      {/* Active Violations & Zombie Notices (Grouped Hairline Lists, Zero Nested Card Spam) */}
      <div className={isAdmin ? "grid gap-4 md:grid-cols-2" : "grid gap-4"}>
        {isAdmin && (
        <section className="campus-panel min-w-0 overflow-hidden px-4 pt-3.5 pb-1" aria-labelledby="home-violations-heading">
          <div className="flex items-center justify-between gap-2 border-b border-campus-line pb-2.5">
            <h2 id="home-violations-heading" className="text-sm font-bold text-campus-ink">未结违停</h2>
            <Link href="/bikes?filter=open" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
          </div>
          {openViolations.length === 0 ? (
            <p className="py-5 text-center text-xs text-campus-muted">暂无未结违停</p>
          ) : (
            <ul className="divide-y divide-campus-line">
              {openViolations.slice(0, 3).map((v) => {
                const badge = VIOLATION_BADGE[v.status];
                return (
                  <li key={v.id} className="min-w-0">
                    <Link href={"/bikes#"+v.id} className="flex min-w-0 items-center justify-between gap-3 py-3 transition-colors hover:text-campus-brand">
                      <div className="min-w-0 flex-1">
                        <p className="[overflow-wrap:anywhere] text-sm font-semibold text-campus-ink">{v.locationLabel}</p>
                        <p className="mt-0.5 truncate text-xs text-campus-muted">
                          {overdueIds.has(v.id) && <strong className="text-campus-terra">超时 · </strong>}{v.violationType} · {formatCampusDate(v.createdAt)}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        )}

        <section className="campus-panel min-w-0 overflow-hidden px-4 pt-3.5 pb-1" aria-labelledby="home-zombies-heading">
          <div className="flex items-center justify-between gap-2 border-b border-campus-line pb-2.5">
            <h2 id="home-zombies-heading" className="text-sm font-bold text-campus-ink">{isAdmin ? "僵尸车待办" : "僵尸车公示与暂存"}</h2>
            <Link href={isAdmin?"/bikes?tab=zombies&filter=active":"/bikes?tab=zombies"} className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
          </div>
          {visibleZombies.length === 0 ? (
            <p className="py-5 text-center text-xs text-campus-muted">{isAdmin ? "暂无待清理车辆" : "暂无公示或暂存车辆"}</p>
          ) : (
            <ul className="divide-y divide-campus-line">
              {visibleZombies.slice(0, 3).map((z) => {
                const badge = ZOMBIE_BADGE[z.stage];
                return (
                  <li key={z.id} className="min-w-0">
                    <Link href={"/bikes?tab=zombies#"+z.id} className="flex min-w-0 items-center justify-between gap-3 py-3 transition-colors hover:text-campus-brand">
                      <div className="min-w-0 flex-1">
                        <p className="[overflow-wrap:anywhere] text-sm font-semibold text-campus-ink">{z.title}</p>
                        <p className="mt-0.5 [overflow-wrap:anywhere] text-xs text-campus-muted">{z.locationLabel}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {isAdmin && <>
        <div className="campus-panel flex justify-between p-4 text-sm font-semibold text-campus-brand">
          <Link href="/stats">决策看板 ›</Link>
          <Link href="/manage?view=report">查看月报 ›</Link>
        </div>
        <LatestMoves action="publish" />
      </>}
      </>
    </main>
  );
}
