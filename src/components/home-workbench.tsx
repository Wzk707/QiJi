"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PublicItem } from "@/types/api";
import type { ParkingZoneStat, SharedBike } from "@/types/bike";
import { itemHref } from "@/lib/api-client";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";

interface HomeWorkbenchProps {
  zones: ParkingZoneStat[];
  sharedBikes: SharedBike[];
  recentItems: PublicItem[];
}

const CROWD_CLS: Record<ParkingZoneStat["crowdLevel"], string> = {
  "紧张": "bg-amber-100 text-amber-800",
  "适中": "bg-blue-100 text-blue-800",
  "宽松": "bg-emerald-100 text-emerald-800",
};

export function HomeWorkbench({ zones, sharedBikes, recentItems }: HomeWorkbenchProps) {
  const router = useRouter();
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const [query, setQuery] = useState("");
  const [feedFilter, setFeedFilter] = useState<"all" | "borrow" | "lost">("all");

  const availableCount = sharedBikes.filter((b) => b.status === "available").length;
  const topZones = [...zones].sort((a, b) => (b.occupied + b.pendingViolationsCount) - (a.occupied + a.pendingViolationsCount)).slice(0, 3);

  const feedEntries = [
    ...sharedBikes
      .filter((b) => b.status === "available")
      .slice(0, 3)
      .map((b) => ({
        id: b.id,
        kind: "borrow" as const,
        title: `${b.code} · ${b.label}`,
        loc: b.parkingZoneLabel,
        tag: "可借",
        tagCls: "bg-emerald-100 text-emerald-800",
        href: "/borrow",
      })),
    ...recentItems
      .filter((i) => i.status !== "resolved")
      .slice(0, 5)
      .map((i) => ({
        id: i.id,
        kind: "lost" as const,
        title: i.title,
        loc: i.locationDetail || i.location,
        tag: i.type === "lost" ? "寻车中" : "无主车",
        tagCls: i.type === "lost" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800",
        href: itemHref(i.id),
      })),
  ];

  const visibleFeed = feedFilter === "all"
    ? feedEntries.slice(0, 6)
    : feedEntries.filter((e) => e.kind === feedFilter).slice(0, 6);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/find?q=${encodeURIComponent(trimmed)}` : "/find");
  }

  return (
    <main id="campus-content" tabIndex={-1}>
      {/* Option A Deep Navy Header Band */}
      <section className="navy-band pt-2 pb-5 sm:pt-3 sm:pb-6" aria-label="快捷搜索与视角">
        <div className="campus-width space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">PTU 校园自行车管理</h1>
              <p className="mt-0.5 text-xs text-white/70">车辆登记 · 规范停放 · 定点借还 · AI 找车</p>
            </div>
            <select
              aria-label="答辩演示视角"
              className="navy-role-select rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white"
              value={role}
              onChange={(e) => switchRole(e.target.value as typeof role)}
            >
              <option value="loser">车主视角</option>
              <option value="finder">上报人视角</option>
              <option value="admin">管理员视角</option>
            </select>
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 shadow-sm">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜车型、停放点，或去查找页拍照找车"
              className="min-w-0 flex-1 bg-transparent text-sm text-campus-ink outline-none placeholder:text-slate-400"
            />
            <Link
              href="/find"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-campus-brand hover:bg-campus-soft"
              aria-label="拍照找车"
              title="拍照找车"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1.4-1.8h4.2L15.5 5h2A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10Z" />
                <circle cx="12" cy="12.5" r="3" />
              </svg>
            </Link>
            <button type="submit" className="campus-button min-h-8 shrink-0 px-3 text-xs">搜索</button>
          </form>
        </div>
      </section>

      <div className="campus-width space-y-5 py-4 pb-12 sm:py-6">
        {/* 2x2 Core Scenario Cards */}
        <section aria-label="核心服务">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Link href="/bikes?tab=archive" className="campus-panel flex items-center gap-3 p-3.5 transition-colors hover:border-campus-brand/40 sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 12h6M9 8h6M9 16h4" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">车辆登记</strong>
                <span className="block truncate text-xs text-campus-muted">档案与二维码</span>
              </span>
            </Link>

            <Link href="/bikes?tab=zones" className="campus-panel flex items-center gap-3 p-3.5 transition-colors hover:border-campus-brand/40 sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">停放管理</strong>
                <span className="block truncate text-xs text-campus-muted">{zones.length} 个停放点</span>
              </span>
            </Link>

            <Link href="/borrow" className="campus-panel flex items-center gap-3 p-3.5 transition-colors hover:border-campus-brand/40 sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="6.5" cy="16.5" r="3" /><circle cx="17.5" cy="16.5" r="3" /><path d="M6.5 16.5 10 9.5h4.5l3 7" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">定点借用</strong>
                <span className="block truncate text-xs text-campus-muted">可借 {availableCount} 辆</span>
              </span>
            </Link>

            <Link href="/find" className="campus-panel flex items-center gap-3 p-3.5 transition-colors hover:border-campus-brand/40 sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">AI 找车</strong>
                <span className="block truncate text-xs text-campus-muted">文字/拍照匹配</span>
              </span>
            </Link>
          </div>
        </section>

        {/* Parking Zone Summary */}
        <section className="space-y-2.5" aria-labelledby="home-zones-heading">
          <div className="flex items-center justify-between">
            <h2 id="home-zones-heading" className="text-sm font-bold text-campus-ink">停放区概况</h2>
            <Link href="/bikes?tab=zones" className="text-xs font-semibold text-campus-brand hover:underline">
              全部 {zones.length} 个 ›
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {topZones.map((zone) => (
              <Link key={zone.id} href="/bikes?tab=zones" className="campus-panel space-y-1.5 p-3 hover:border-campus-brand/40">
                <p className="truncate text-xs font-bold text-campus-ink">{zone.name}</p>
                <p className="text-sm font-bold text-campus-navy tabular-nums">
                  {zone.occupied}<span className="ml-0.5 text-xs font-normal text-campus-muted">条记录</span>
                </p>
                <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${zone.pendingViolationsCount > 0 ? "bg-amber-100 text-amber-800" : CROWD_CLS[zone.crowdLevel]}`}>
                  {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : `黄车 ${zone.availableSharedCount}`}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Live Feed */}
        <section className="space-y-2.5" aria-labelledby="home-feed-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="home-feed-heading" className="text-sm font-bold text-campus-ink">最新动态</h2>
            <div className="clean-tabs" role="group" aria-label="动态筛选">
              <button type="button" aria-pressed={feedFilter === "all"} onClick={() => setFeedFilter("all")}>全部</button>
              <button type="button" aria-pressed={feedFilter === "borrow"} onClick={() => setFeedFilter("borrow")}>可借</button>
              <button type="button" aria-pressed={feedFilter === "lost"} onClick={() => setFeedFilter("lost")}>寻车</button>
            </div>
          </div>

          <ul className="grid gap-2.5 sm:grid-cols-2">
            {visibleFeed.map((entry) => (
              <li key={entry.id}>
                <Link href={entry.href} className="campus-panel flex items-center justify-between gap-3 px-4 py-3 hover:border-campus-brand/40">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-campus-ink">{entry.title}</p>
                    <p className="mt-0.5 truncate text-xs text-campus-muted">{entry.loc}</p>
                  </div>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${entry.tagCls}`}>
                    {entry.tag}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
