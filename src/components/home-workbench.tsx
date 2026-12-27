"use client";

import { governanceReport } from "@/lib/governance-report";
import type { ReactNode } from "react";
import { ManagementLayout } from "./management-layout";
import { BikeScanner } from "./bike-scanner";
import Link from "next/link";
import type { ParkingZoneStat, PublicViolation, PublicZombie } from "@/types/bike";
import { LatestMoves } from "./moves";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

function StudentLayout({children}:{children:ReactNode}) { return <>{children}</>; }

interface HomeWorkbenchProps {
  now: number;
  alertCount:number;
  demoMode?: boolean;
  registeredCount: number;
  myPendingMoveRequests: number;
  campusPendingMoveRequests: number;
  zones: ParkingZoneStat[];
  violations: PublicViolation[];
  zombies: PublicZombie[];
}

const VIOLATION_BADGE: Record<PublicViolation["status"], { label: string; cls: string }> = {
  pending: { label: "待处理", cls: "bg-campus-terra-soft text-campus-terra" },
  notified: { label: "已通知挪车", cls: "bg-amber-50 text-amber-800" },
  resolved: { label: "已结案", cls: "bg-campus-soft text-campus-brand" },
};

const ZOMBIE_BADGE: Record<PublicZombie["stage"], { label: string; cls: string }> = {
  reported: { label: "待核查", cls: "bg-[#f2ede4] text-campus-muted" },
  public_notice: { label: "公示中", cls: "bg-amber-50 text-amber-800" },
  impounded: { label: "已暂存", cls: "bg-campus-soft text-campus-brand" },
  cleared: { label: "已清理", cls: "bg-campus-soft text-campus-brand" },
};

export function HomeWorkbench({
  demoMode = true,
  registeredCount,
  myPendingMoveRequests,
  campusPendingMoveRequests,
  now, alertCount, zones,
  violations,
  zombies,
}: HomeWorkbenchProps) {
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const isAdmin = demoMode && role === "admin";

  const report = governanceReport(violations, now);
  const openViolations = report.open;
  const due = zombies.filter(z => z.stage === "public_notice" && z.noticeUntil && Date.parse(z.noticeUntil) <= now);
  const overdueIds = new Set(report.overdue.map(v => v.id));
  const activeZombies = zombies.filter((z) => z.stage !== "cleared");
  const visibleZombies = isAdmin ? activeZombies : zombies.filter(z => z.stage === "public_notice" || z.stage === "impounded");
  const topZones = [...zones]
    .sort((a, b) => b.pendingViolationsCount - a.pendingViolationsCount || b.totalViolationsCount - a.totalViolationsCount)
    .slice(0, 3);

  const Layout = isAdmin ? ManagementLayout : StudentLayout;
  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-4 pb-12 sm:py-6">
      <Layout current="home">
      {/* Editorial Top Summary Bar (No Heavy Dark Slab) */}
      <section className="space-y-3" aria-label={isAdmin ? "治理概览" : "骑行服务"}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-campus-ink sm:text-xl">{isAdmin?"治理工作台":"骑行服务"}</h1>
          </div>
          {demoMode && (
            <div className="navy-role-pill">
              <select
                aria-label="切换视角"
                className="navy-role-select"
                value={isAdmin ? "admin" : "loser"}
                onChange={(e) => switchRole(e.target.value as "loser" | "admin")}
              >
                <option value="loser">学生视角</option>
                <option value="admin">管理员视角</option>
              </select>
            </div>
          )}
        </div>

        {isAdmin && <dl className="campus-panel grid grid-cols-3 divide-x divide-campus-line py-3.5 text-center sm:py-4">
          <div className="px-2">
            <dd className="text-xl font-bold tracking-tight text-campus-ink tabular-nums sm:text-2xl">
              {registeredCount}<span className="ml-0.5 text-xs font-medium text-campus-muted">辆</span>
            </dd>
            <dt className="mt-0.5 text-xs text-campus-muted">已登记车辆</dt>
          </div>
          <div className="px-2">
            <dd className="text-xl font-bold tracking-tight text-campus-terra tabular-nums sm:text-2xl">
              {openViolations.length}<span className="ml-0.5 text-xs font-medium text-campus-muted">条</span>
            </dd>
            <dt className="mt-0.5 text-xs text-campus-muted">待处理违停</dt>
          </div>
          <div className="px-2">
            <dd className="text-xl font-bold tracking-tight text-campus-brand tabular-nums sm:text-2xl">
              {activeZombies.length}<span className="ml-0.5 text-xs font-medium text-campus-muted">辆</span>
            </dd>
            <dt className="mt-0.5 text-xs text-campus-muted">待清理僵尸车</dt>
          </div>
        </dl>}
      </section>

      {/* Subtle Context-Aware Notice Strip */}
      {!isAdmin && myPendingMoveRequests > 0 && (
        <Link
          href="/archive"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-terra-line bg-campus-terra-soft px-4 py-3 text-xs font-semibold text-campus-terra transition-colors hover:bg-[#fae6d7]"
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
          href="/stats"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-line bg-campus-soft px-4 py-3 text-xs font-semibold text-campus-brand transition-colors hover:bg-[#e3eee7]"
        >
          <span className="truncate">全校待响应挪车 {campusPendingMoveRequests} 条</span>
          <span className="shrink-0">决策看板 ›</span>
        </Link>
      )}

      {!isAdmin&&alertCount>0&&<Link href="/me" className="block rounded-xl bg-campus-soft p-4 text-sm font-bold text-campus-brand">你有 {alertCount} 条迁移提醒 · 查看详情 ›</Link>}
      <section aria-label="核心服务">
        <div className={`campus-panel grid divide-x divide-campus-line overflow-hidden ${isAdmin?"grid-cols-3":"grid-cols-4"}`}>
          <Link href={isAdmin ? "/moves?new=1" : "/archive"} className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-bg lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 10h7M8.5 14h4.5" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">{isAdmin ? "批量迁移" : "车辆登记"}</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">{isAdmin ? "关联工单并发布" : "二维码挪车贴纸"}</span>
            </span>
          </Link>

          {!isAdmin && <BikeScanner />}

          <Link href={isAdmin?"/bikes":"/bikes?report=1"} className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-bg lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">{isAdmin?"处理违停":"违停上报"}</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">{isAdmin?"核查待办工单":"上传现场照片"}</span>
            </span>
          </Link>

          <Link href="/bikes?tab=zombies" className="flex min-w-0 flex-col items-center gap-1.5 px-1 py-3.5 text-center transition-colors hover:bg-campus-bg lg:flex-row lg:justify-center lg:gap-2.5 lg:px-4 lg:py-4 lg:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">{isAdmin ? "僵尸车清理" : "僵尸车上报"}</strong>
              <span className="hidden truncate text-xs text-campus-muted lg:block">公示与暂存</span>
            </span>
          </Link>
        </div>
      </section>

      {!isAdmin && <LatestMoves action="find" />}
      {isAdmin && (
        <section className="campus-panel divide-y divide-campus-line px-4 text-sm">
          <h2 className="py-3 font-bold">今日待办</h2>
          {[
            {label:"超过 24 小时未结", rows: report.overdue, path:"/bikes"},
            {label:"公示到期待复核", rows: due, path:"/bikes?tab=zombies"},
            {label:"待核查僵尸车", rows: zombies.filter(z => z.stage === "reported"), path:"/bikes?tab=zombies"},
          ].map(({label,rows,path}) => (
            <Link key={label} href={path + (rows.length ? "#" + rows[0].id : "")} className="flex justify-between py-3">
              {label}<strong className={rows.length ? "text-campus-terra" : "text-campus-muted"}>{rows.length} ›</strong>
            </Link>
          ))}
        </section>
      )}

      {/* Active Violations & Zombie Notices (Grouped Hairline Lists, Zero Nested Card Spam) */}
      <div className={isAdmin ? "grid gap-4 md:grid-cols-2" : "grid gap-4"}>
        {isAdmin && (
        <section className="campus-panel min-w-0 overflow-hidden px-4 pt-3.5 pb-1" aria-labelledby="home-violations-heading">
          <div className="flex items-center justify-between gap-2 border-b border-campus-line pb-2.5">
            <h2 id="home-violations-heading" className="text-sm font-bold text-campus-ink">未结违停</h2>
            <Link href="/bikes" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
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
            <Link href="/bikes?tab=zombies" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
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

      {isAdmin && (
      <section className="space-y-2.5" aria-labelledby="home-zones-heading">
        <div className="flex items-center justify-between">
          <h2 id="home-zones-heading" className="text-sm font-bold text-campus-ink">重点停放区</h2>
          <Link href="/bikes?tab=zones" className="text-xs font-semibold text-campus-brand hover:underline">
            全部 {zones.length} 个 ›
          </Link>
        </div>
        <div className="campus-panel divide-y divide-campus-line px-4">
          {topZones.map((zone) => (
            <Link key={zone.id} href={"/bikes?tab=zones#"+zone.id} className="flex items-center gap-3 py-3 hover:text-campus-brand">
              <p className="min-w-0 flex-1 text-sm font-semibold">{zone.name.replace(/周边停放区|停放区|非机动车区|集中停放棚|南排棚区/g, "")}</p>
              <p className="truncate text-xs text-campus-muted tabular-nums">累计 <strong className="text-campus-ink">{zone.totalViolationsCount}</strong> 单</p>
              <span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ${zone.pendingViolationsCount > 0 ? "bg-campus-terra-soft text-campus-terra" : "bg-campus-soft text-campus-brand"}`}>
                {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "无未结违停"}
              </span>
            </Link>
          ))}
        </div>
      </section>
      )}
      {isAdmin && <>
        <section className="campus-panel space-y-3 p-4 text-sm">
          <h2 className="font-bold">治理月报</h2>
          <p>{report.summary}</p>
          {report.places.slice(0,3).map(group => (
            <Link className="flex justify-between gap-3" key={group[0].id} href={"/bikes#"+group[0].id}>
              {report.label(group[0])}<strong className="shrink-0">{group.length} 单 ›</strong>
            </Link>
          ))}
          {report.repeated.map(group => (
            <details key={group[0].id} className="border-t border-campus-line pt-3">
              <summary className="cursor-pointer font-semibold">同车关联 {group.length} 单 · {report.label(group[0])}</summary>
              {group.map(v => <Link key={v.id} className="block py-2 text-campus-brand" href={"/bikes#"+v.id}>{formatCampusDate(v.createdAt)} · {v.locationLabel} ›</Link>)}
            </details>
          ))}
          <Link href="/agent" className="block font-semibold text-campus-brand">向小智查询巡查建议 ›</Link>
        </section>
        <LatestMoves action="publish" />
      </>}
      </Layout>
    </main>
  );
}
