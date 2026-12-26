"use client";

import Link from "next/link";
import type { ParkingZoneStat, PublicViolation, PublicZombie } from "@/types/bike";
import { LatestMoves } from "./moves";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

interface HomeWorkbenchProps {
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
  alertCount, zones,
  violations,
  zombies,
}: HomeWorkbenchProps) {
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const isAdmin = demoMode && role === "admin";

  const openViolations = violations.filter((v) => v.status !== "resolved");
  const activeZombies = zombies.filter((z) => z.stage !== "cleared");
  const topZones = [...zones]
    .sort((a, b) => (b.pendingViolationsCount * 10 + b.registeredCount) - (a.pendingViolationsCount * 10 + a.registeredCount))
    .slice(0, 3);

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-4 pb-12 sm:py-6">
      {/* Editorial Top Summary Bar (No Heavy Dark Slab) */}
      <section className="space-y-3" aria-label="校园自行车治理概览">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-campus-ink sm:text-xl">{isAdmin?"治理工作台":"校园骑行概览"}</h1>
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

        <dl className="campus-panel grid grid-cols-3 divide-x divide-campus-line py-3.5 text-center sm:py-4">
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
        </dl>
      </section>

      {/* Subtle Context-Aware Notice Strip */}
      {!isAdmin && myPendingMoveRequests > 0 && (
        <Link
          href="/archive"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-terra-line bg-campus-terra-soft px-4 py-3 text-xs font-semibold text-campus-terra transition-colors hover:bg-[#fae6d7]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full bg-campus-terra" aria-hidden="true" />
            <span className="truncate">{`你的名下有 ${myPendingMoveRequests} 条待响应挪车提醒，请及时处理`}</span>
          </span>
          <span className="shrink-0">去确认 ›</span>
        </Link>
      )}

      {isAdmin && (
        <Link
          href="/stats"
          className="flex items-center justify-between gap-3 rounded-xl border border-campus-line bg-campus-soft px-4 py-3 text-xs font-semibold text-campus-brand transition-colors hover:bg-[#e3eee7]"
        >
          <span className="truncate">全校待响应挪车 {campusPendingMoveRequests} 条 · 查看违停高发点位与决策看板</span>
          <span className="shrink-0">决策看板 ›</span>
        </Link>
      )}

      {!isAdmin&&alertCount>0&&<Link href="/me" className="block rounded-xl bg-campus-soft p-4 text-sm font-bold text-campus-brand">你有 {alertCount} 条迁移提醒 · 查看详情 ›</Link>}
      <Link href={isAdmin?"/moves?new=1":"/agent?service=lost"} className="flex items-center justify-between gap-3 rounded-2xl bg-campus-brand px-5 py-4 text-white">
        <span><strong className="block text-lg">{isAdmin?"发布迁移公告":"我的车去哪了？"}</strong>
        <span className="text-sm text-white/85">{isAdmin?"核对现场照片，关联待结工单":"按地点、时间或照片查找"}</span></span>
        <span aria-hidden="true" className="text-2xl">→</span>
      </Link>
      {/* 3 Clean Editorial Quick Actions (Unified Single Card, Fine Forest-Green Icons) */}
      <section aria-label="核心服务">
        <div className="campus-panel grid grid-cols-3 divide-x divide-campus-line overflow-hidden">
          <Link href="/archive" className="flex min-w-0 flex-col items-center gap-1.5 px-2 py-3.5 text-center transition-colors hover:bg-campus-bg sm:flex-row sm:justify-center sm:gap-2.5 sm:px-4 sm:py-4 sm:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 10h7M8.5 14h4.5" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">车辆登记</strong>
              <span className="hidden truncate text-xs text-campus-muted sm:block">二维码挪车贴纸</span>
            </span>
          </Link>

          <Link href={isAdmin?"/bikes":"/bikes?report=1"} className="flex min-w-0 flex-col items-center gap-1.5 px-2 py-3.5 text-center transition-colors hover:bg-campus-bg sm:flex-row sm:justify-center sm:gap-2.5 sm:px-4 sm:py-4 sm:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">{isAdmin?"处理违停":"拍违停上报"}</strong>
              <span className="hidden truncate text-xs text-campus-muted sm:block">{isAdmin?"核查待办工单":"上传现场照片"}</span>
            </span>
          </Link>

          <Link href="/bikes?tab=zombies" className="flex min-w-0 flex-col items-center gap-1.5 px-2 py-3.5 text-center transition-colors hover:bg-campus-bg sm:flex-row sm:justify-center sm:gap-2.5 sm:px-4 sm:py-4 sm:text-left">
            <span className="shrink-0 text-campus-brand" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">僵尸车清理</strong>
              <span className="hidden truncate text-xs text-campus-muted sm:block">公示与暂存</span>
            </span>
          </Link>
        </div>
      </section>

      {/* Relocation Announcements */}
      <LatestMoves />

      {/* Active Violations & Zombie Notices (Grouped Hairline Lists, Zero Nested Card Spam) */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="campus-panel min-w-0 overflow-hidden px-4 pt-3.5 pb-1" aria-labelledby="home-violations-heading">
          <div className="flex items-center justify-between gap-2 border-b border-campus-line pb-2.5">
            <h2 id="home-violations-heading" className="text-sm font-bold text-campus-ink">违停工单</h2>
            <Link href="/bikes" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
          </div>
          {violations.length === 0 ? (
            <p className="py-5 text-center text-xs text-campus-muted">暂无违停工单。</p>
          ) : (
            <ul className="divide-y divide-campus-line">
              {[...openViolations,...violations.filter(v=>v.status==="resolved")].slice(0, 3).map((v) => {
                const badge = VIOLATION_BADGE[v.status];
                return (
                  <li key={v.id} className="min-w-0">
                    <Link href={"/bikes#"+v.id} className="flex min-w-0 items-center justify-between gap-3 py-3 transition-colors hover:text-campus-brand">
                      <div className="min-w-0 flex-1">
                        <p className="[overflow-wrap:anywhere] text-sm font-semibold text-campus-ink">{v.locationLabel}</p>
                        <p className="mt-0.5 truncate text-xs text-campus-muted">
                          {v.violationType} · {formatCampusDate(v.createdAt)}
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

        <section className="campus-panel min-w-0 overflow-hidden px-4 pt-3.5 pb-1" aria-labelledby="home-zombies-heading">
          <div className="flex items-center justify-between gap-2 border-b border-campus-line pb-2.5">
            <h2 id="home-zombies-heading" className="text-sm font-bold text-campus-ink">僵尸车公示与暂存</h2>
            <Link href="/bikes?tab=zombies" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
          </div>
          {zombies.length === 0 ? (
            <p className="py-5 text-center text-xs text-campus-muted">暂无待清理僵尸车。</p>
          ) : (
            <ul className="divide-y divide-campus-line">
              {zombies.slice(0, 3).map((z) => {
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

      {/* Key Parking Zones */}
      <section className="space-y-2.5" aria-labelledby="home-zones-heading">
        <div className="flex items-center justify-between">
          <h2 id="home-zones-heading" className="text-sm font-bold text-campus-ink">重点停放区</h2>
          <Link href="/bikes?tab=zones" className="text-xs font-semibold text-campus-brand hover:underline">
            全部 {zones.length} 个 ›
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {topZones.map((zone) => (
            <Link key={zone.id} href={"/bikes?tab=zones#"+zone.id} className="campus-panel min-w-0 space-y-1.5 overflow-hidden p-3 transition-colors hover:border-campus-brand/40 sm:p-3.5">
              <p className="truncate text-xs font-bold text-campus-ink">{zone.name.replace(/周边停放区|停放区|非机动车区|集中停放棚|南排棚区/g, "")}</p>
              <p className="truncate text-xs text-campus-muted tabular-nums">登记 <strong className="text-campus-ink">{zone.registeredCount}</strong> 辆</p>
              <span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ${zone.pendingViolationsCount > 0 ? "bg-campus-terra-soft text-campus-terra" : "bg-campus-soft text-campus-brand"}`}>
                {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "秩序正常"}
              </span>
            </Link>
          ))}
        </div>
      </section>

    </main>
  );
}
