"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PublicItem } from "@/types/api";
import type { ParkingZoneStat } from "@/types/bike";
import { itemHref } from "@/lib/api-client";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";

interface HomeWorkbenchProps {
  zones: ParkingZoneStat[];
  recentItems: PublicItem[];
}

export function HomeWorkbench({ zones, recentItems }: HomeWorkbenchProps) {
  const router = useRouter();
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();
  const [query, setQuery] = useState("");
  const [feedFilter, setFeedFilter] = useState<"all" | "lost" | "found">("all");

  const topZones = [...zones]
    .sort((a, b) => (b.pendingViolationsCount * 10 + b.registeredCount + b.openReportsCount) - (a.pendingViolationsCount * 10 + a.registeredCount + a.openReportsCount))
    .slice(0, 3);

  const openItems = recentItems.filter((i) => i.status !== "resolved");
  const visibleFeed = (feedFilter === "all" ? openItems : openItems.filter((i) => i.type === feedFilter)).slice(0, 6);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/find?q=${encodeURIComponent(trimmed)}` : "/find");
  }

  return (
    <main id="campus-content" tabIndex={-1}>
      <section className="navy-band pt-1 pb-5 sm:pt-3 sm:pb-6" aria-label="搜索与视角">
        <div className="campus-width space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">校园自行车服务</h1>
            <select
              aria-label="切换视角"
              className="navy-role-select rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white"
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
              placeholder="搜车型、停放点，或拍照找车"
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
        {/* 3 Core Actions */}
        <section aria-label="快捷入口">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
            <Link href="/bikes?tab=archive" className="campus-panel flex flex-col items-center gap-2 p-3.5 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:text-left sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 12h6M9 8h6M9 16h4" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">车辆登记</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">档案与二维码</span>
              </span>
            </Link>

            <Link href="/bikes?tab=violations" className="campus-panel flex flex-col items-center gap-2 p-3.5 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:text-left sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">违停上报</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">治理乱停乱放</span>
              </span>
            </Link>

            <Link href="/agent" className="campus-panel flex flex-col items-center gap-2 p-3.5 text-center transition-colors hover:border-campus-brand/40 sm:flex-row sm:text-left sm:p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H9.5L5 19.5V16h-.5v-9.5Z" /></svg>
              </span>
              <span className="min-w-0">
                <strong className="block truncate text-sm font-bold text-campus-ink">小智找车</strong>
                <span className="hidden truncate text-xs text-campus-muted sm:block">AI 跨模态匹配</span>
              </span>
            </Link>
          </div>
        </section>

        {/* Parking Zone Focus */}
        <section className="space-y-2.5" aria-labelledby="home-zones-heading">
          <div className="flex items-center justify-between">
            <h2 id="home-zones-heading" className="text-sm font-bold text-campus-ink">停放区动态</h2>
            <Link href="/bikes" className="text-xs font-semibold text-campus-brand hover:underline">
              全部 {zones.length} 个 ›
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {topZones.map((zone) => (
              <Link key={zone.id} href="/bikes" className="campus-panel space-y-1.5 p-3 hover:border-campus-brand/40">
                <p className="truncate text-xs font-bold text-campus-ink">{zone.name.replace(/停放区|非机动车区|集中停放棚|南排棚区/g, "")}</p>
                <p className="text-xs text-campus-muted tabular-nums">
                  登记 <strong className="text-campus-ink">{zone.registeredCount}</strong> · 动态 <strong className="text-campus-ink">{zone.openReportsCount}</strong>
                </p>
                <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${zone.pendingViolationsCount > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
                  {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "秩序正常"}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Latest Vehicle Feed */}
        <section className="space-y-2.5" aria-labelledby="home-feed-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="home-feed-heading" className="text-sm font-bold text-campus-ink">最新动态</h2>
            <div className="clean-tabs" role="group" aria-label="动态筛选">
              <button type="button" aria-pressed={feedFilter === "all"} onClick={() => setFeedFilter("all")}>全部</button>
              <button type="button" aria-pressed={feedFilter === "lost"} onClick={() => setFeedFilter("lost")}>寻车</button>
              <button type="button" aria-pressed={feedFilter === "found"} onClick={() => setFeedFilter("found")}>无主车</button>
            </div>
          </div>

          <ul className="grid gap-2.5 sm:grid-cols-2">
            {visibleFeed.map((item) => (
              <li key={item.id}>
                <Link href={itemHref(item.id)} className="campus-panel flex items-center justify-between gap-3 px-4 py-3 hover:border-campus-brand/40">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-campus-ink">{item.title}</p>
                    <p className="mt-0.5 truncate text-xs text-campus-muted">{item.locationDetail || item.location}</p>
                  </div>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${item.type === "lost" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"}`}>
                    {item.type === "lost" ? "寻车" : "无主车"}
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
