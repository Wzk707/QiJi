"use client";

import Link from "next/link";
import type { ParkingZoneStat, PublicViolation, PublicZombie } from "@/types/bike";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

interface HomeWorkbenchProps {
  demoMode?: boolean;
  registeredCount: number;
  myPendingMoveRequests: number;
  campusPendingMoveRequests: number;
  zones: ParkingZoneStat[];
  violations: PublicViolation[];
  zombies: PublicZombie[];
}

const VIOLATION_BADGE: Record<PublicViolation["status"], { label: string; cls: string }> = {
  pending: { label: "待处理", cls: "bg-red-50 text-red-700" },
  notified: { label: "已通知挪车", cls: "bg-amber-100 text-amber-800" },
  resolved: { label: "已结案", cls: "bg-emerald-50 text-emerald-700" },
};

const ZOMBIE_BADGE: Record<PublicZombie["stage"], { label: string; cls: string }> = {
  reported: { label: "待核查", cls: "bg-slate-100 text-slate-700" },
  public_notice: { label: "公示中", cls: "bg-amber-100 text-amber-800" },
  impounded: { label: "已暂存", cls: "bg-sky-50 text-sky-700" },
  cleared: { label: "已清理", cls: "bg-emerald-50 text-emerald-700" },
};

export function HomeWorkbench({
  demoMode = true,
  registeredCount,
  myPendingMoveRequests,
  campusPendingMoveRequests,
  zones,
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
    <main id="campus-content" tabIndex={-1}>
      <section className="navy-band pt-1 pb-5 sm:pt-3 sm:pb-6" aria-label="校园自行车治理概览">
        <div className="campus-width space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-bold tracking-tight text-white/95 sm:text-lg">今日概览</h1>
            {demoMode && (
              <select
                aria-label="切换视角"
                className="navy-role-select rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white"
                value={isAdmin ? "admin" : "loser"}
                onChange={(e) => switchRole(e.target.value as "loser" | "admin")}
              >
                <option value="loser">学生视角</option>
                <option value="admin">管理员视角</option>
              </select>
            )}
          </div>

          <dl className="grid grid-cols-3 gap-2.5 sm:max-w-lg sm:gap-5">
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <dt className="text-[11px] text-white/70">已登记车辆</dt>
              <dd className="mt-0.5 text-lg font-bold text-white tabular-nums">{registeredCount} 辆</dd>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <dt className="text-[11px] text-white/70">待处理违停</dt>
              <dd className="mt-0.5 text-lg font-bold text-white tabular-nums">{openViolations.length} 条</dd>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <dt className="text-[11px] text-white/70">待清理僵尸车</dt>
              <dd className="mt-0.5 text-lg font-bold text-white tabular-nums">{activeZombies.length} 辆</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="campus-width space-y-5 py-4 pb-12 sm:py-6">
        {/* Context-Aware Action Banner */}
        {!isAdmin && myPendingMoveRequests > 0 && (
          <Link
            href="/archive"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 hover:bg-amber-100/70"
          >
            <span>{`你的名下有 ${myPendingMoveRequests} 条待响应挪车提醒，请及时处理`}</span>
            <span className="shrink-0 text-amber-800">去确认 ›</span>
          </Link>
        )}

        {isAdmin && (
          <Link
            href="/stats"
            className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-campus-soft px-4 py-3 text-xs font-semibold text-campus-navy hover:bg-sky-100/60"
          >
            <span>全校待响应挪车 {campusPendingMoveRequests} 条 · 查看违停高发点位与决策看板</span>
            <span className="shrink-0 text-campus-brand">决策看板 ›</span>
          </Link>
        )}

        {/* 3 Core Governance Actions */}
        <section aria-label="核心服务">
          <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
            <Link href="/archive" className="campus-panel flex min-w-0 flex-col items-center gap-2 overflow-hidden p-3 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:p-4 sm:text-left">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 10h7M8.5 14h4.5" /></svg>
              </span>
              <span className="w-full min-w-0">
                <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">车辆登记</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">二维码挪车贴纸</span>
              </span>
            </Link>

            <Link href="/bikes" className="campus-panel flex min-w-0 flex-col items-center gap-2 overflow-hidden p-3 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:p-4 sm:text-left">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
              </span>
              <span className="w-full min-w-0">
                <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">拍违停上报</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">AI 自动填单</span>
              </span>
            </Link>

            <Link href="/bikes?tab=zombies" className="campus-panel flex min-w-0 flex-col items-center gap-2 overflow-hidden p-3 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:p-4 sm:text-left">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
              </span>
              <span className="w-full min-w-0">
                <strong className="block truncate text-xs font-bold text-campus-ink sm:text-sm">僵尸车清理</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">公示与暂存</span>
              </span>
            </Link>
          </div>
        </section>

        {/* Key Parking Zones */}
        <section className="space-y-2.5" aria-labelledby="home-zones-heading">
          <div className="flex items-center justify-between">
            <h2 id="home-zones-heading" className="text-sm font-bold text-campus-ink">重点停放区</h2>
            <Link href="/bikes?tab=zones" className="text-xs font-semibold text-campus-brand hover:underline">
              全部 {zones.length} 个 ›
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            {topZones.map((zone) => (
              <Link key={zone.id} href="/bikes?tab=zones" className="campus-panel min-w-0 space-y-1.5 overflow-hidden p-2.5 hover:border-campus-brand/40 sm:p-3">
                <p className="truncate text-xs font-bold text-campus-ink">{zone.name.replace(/停放区|非机动车区|集中停放棚|南排棚区/g, "")}</p>
                <p className="truncate text-xs text-campus-muted tabular-nums">登记 <strong className="text-campus-ink">{zone.registeredCount}</strong> 辆</p>
                <span className={`inline-block max-w-full truncate rounded px-1.5 py-0.5 text-[11px] font-semibold ${zone.pendingViolationsCount > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
                  {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "秩序正常"}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Active Violations & Zombie Notices */}
        <div className="grid gap-4 md:grid-cols-2">
          <section className="min-w-0 space-y-2.5" aria-labelledby="home-violations-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="home-violations-heading" className="text-sm font-bold text-campus-ink">最新违停工单</h2>
              <Link href="/bikes" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
            </div>
            {violations.length === 0 ? (
              <p className="campus-panel px-3.5 py-4 text-center text-xs text-campus-muted">暂无违停工单。</p>
            ) : (
              <ul className="space-y-2">
                {violations.slice(0, 3).map((v) => {
                  const badge = VIOLATION_BADGE[v.status];
                  return (
                    <li key={v.id} className="min-w-0">
                      <Link href="/bikes" className="campus-panel flex min-w-0 items-center justify-between gap-3 overflow-hidden px-3.5 py-3 hover:border-campus-brand/40">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-campus-ink">{v.locationLabel}</p>
                          <p className="mt-0.5 truncate text-xs text-campus-muted">
                            {v.violationType} · {formatCampusDate(v.createdAt)}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="min-w-0 space-y-2.5" aria-labelledby="home-zombies-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="home-zombies-heading" className="text-sm font-bold text-campus-ink">僵尸车公示与暂存</h2>
              <Link href="/bikes?tab=zombies" className="shrink-0 text-xs font-semibold text-campus-brand hover:underline">全部 ›</Link>
            </div>
            {zombies.length === 0 ? (
              <p className="campus-panel px-3.5 py-4 text-center text-xs text-campus-muted">暂无待清理僵尸车。</p>
            ) : (
              <ul className="space-y-2">
                {zombies.slice(0, 3).map((z) => {
                  const badge = ZOMBIE_BADGE[z.stage];
                  return (
                    <li key={z.id} className="min-w-0">
                      <Link href="/bikes?tab=zombies" className="campus-panel flex min-w-0 items-center justify-between gap-3 overflow-hidden px-3.5 py-3 hover:border-campus-brand/40">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-campus-ink">{z.title}</p>
                          <p className="mt-0.5 truncate text-xs text-campus-muted">{z.locationLabel}</p>
                        </div>
                        <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Secondary Helper Entry: AI Find Bike */}
        <div className="campus-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <span className="text-campus-muted">找不到自己的车，或发现无主单车？</span>
          <div className="flex items-center gap-3 font-semibold text-campus-brand">
            <Link href="/find" className="hover:underline">寻车/无主广场 ›</Link>
            <Link href="/agent" className="hover:underline">小智 AI 助手 ›</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
