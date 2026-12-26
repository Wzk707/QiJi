"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import type { CampusPlaceId } from "@/types/api";
import type { BorrowRecord, ParkingZoneStat, SharedBike } from "@/types/bike";
import { useDemoRole } from "./demo-shell";

const STATUS_META: Record<SharedBike["status"], { label: string; cls: string }> = {
  available: { label: "可借用", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  borrowed: { label: "借用中", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  maintenance: { label: "维护中", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

function formatTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function BorrowHub() {
  const role = useDemoRole();
  const [bikes, setBikes] = useState<SharedBike[]>([]);
  const [records, setRecords] = useState<BorrowRecord[]>([]);
  const [zones, setZones] = useState<ParkingZoneStat[]>([]);
  const [typeFilter, setTypeFilter] = useState<"all" | "自行车" | "电动车">("all");
  const [returnZoneId, setReturnZoneId] = useState<CampusPlaceId>("weizhuang-dining");
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [borrowRes, zoneRes] = await Promise.all([
          campusApi.borrowList(role, controller.signal),
          campusApi.parkingZones(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setBikes(borrowRes.bikes);
        setRecords(borrowRes.records);
        setZones(zoneRes.zones);
        if (zoneRes.zones[0] && !returnZoneId) {
          setReturnZoneId(zoneRes.zones[0].campusPlaceId);
        }
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) setError(getErrorMessage(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [role, refresh, returnZoneId]);

  const activeRecord = records.find((r) => r.status === "active");
  const visibleBikes = typeFilter === "all" ? bikes : bikes.filter((b) => b.vehicleType === typeFilter);
  const availableCount = bikes.filter((b) => b.status === "available").length;

  async function handleBorrow(bike: SharedBike) {
    if (busyId) return;
    setBusyId(bike.id);
    setError("");
    setNotice("");
    try {
      await campusApi.borrowBike(bike.id, role);
      setNotice(`已借出 ${bike.code}（${bike.parkingZoneLabel}），请归还至校内规范停放点。`);
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleReturn(record: BorrowRecord) {
    if (busyId) return;
    setBusyId(record.id);
    setError("");
    setNotice("");
    try {
      const { record: updated } = await campusApi.returnBike(record.id, returnZoneId, role);
      setNotice(`已归还 ${updated.bikeCode} 至「${updated.toZoneLabel ?? "指定停放点"}」。`);
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <main id="campus-content" tabIndex={-1}>
      <section className="navy-band pt-2 pb-5 sm:pt-4 sm:pb-6" aria-label="校内定点借还">
        <div className="campus-width flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">定点借用</h1>
            <p className="mt-1 text-xs text-white/75">
              校内公用单车定点借还 · 归还至 PTU 规范停车点
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/85 tabular-nums">
            <span className="rounded-md bg-white/12 px-2.5 py-1">可借 {availableCount}/{bikes.length} 辆</span>
            <Link href="/bikes" className="rounded-md bg-white/12 px-2.5 py-1 hover:bg-white/20">查看停放点 ›</Link>
          </div>
        </div>
      </section>

      <div className="campus-width space-y-4 py-4 pb-12 sm:py-6">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-sky-200 bg-campus-soft px-3.5 py-2.5 text-xs font-medium text-campus-brand">{notice}</p>}

        {activeRecord && (
          <section className="campus-panel border-campus-brand/30 bg-campus-soft/50 p-4 sm:p-5" aria-labelledby="active-borrow-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="active-borrow-heading" className="text-sm font-bold text-campus-ink">
                  当前借用：{activeRecord.bikeCode} · {activeRecord.bikeLabel}
                </h2>
                <p className="mt-0.5 text-xs text-campus-muted">
                  取车点：{activeRecord.fromZoneLabel} · 借出时间 {formatTime(activeRecord.borrowedAt)}
                </p>
              </div>
              <span className="rounded-md bg-campus-brand px-2 py-0.5 text-xs font-semibold text-white">骑行中</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="return-zone">选择归还停放点</label>
              <select
                id="return-zone"
                className="campus-control min-w-0 flex-1 bg-white text-xs sm:max-w-xs"
                value={returnZoneId}
                onChange={(e) => setReturnZoneId(e.target.value as CampusPlaceId)}
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.campusPlaceId}>
                    {z.zone} · {z.name}（{z.crowdLevel}）
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="campus-button campus-button--primary-blue min-h-9 shrink-0 px-4 text-xs"
                disabled={busyId === activeRecord.id}
                onClick={() => void handleReturn(activeRecord)}
              >
                {busyId === activeRecord.id ? "归还中…" : "定点还车"}
              </button>
            </div>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="clean-tabs" role="group" aria-label="车型筛选">
            <button type="button" aria-pressed={typeFilter === "all"} onClick={() => setTypeFilter("all")}>全部</button>
            <button type="button" aria-pressed={typeFilter === "自行车"} onClick={() => setTypeFilter("自行车")}>自行车</button>
            <button type="button" aria-pressed={typeFilter === "电动车"} onClick={() => setTypeFilter("电动车")}>电单车</button>
          </div>
          <span className="text-xs text-campus-muted">商业共享单车请在对应官方小程序扫码</span>
        </div>

        {loading ? (
          <div className="campus-panel space-y-3 p-5" role="status">
            <div className="campus-skeleton h-5 w-32" />
            <div className="campus-skeleton h-14 w-full" />
            <div className="campus-skeleton h-14 w-full" />
          </div>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {visibleBikes.map((bike) => {
              const meta = STATUS_META[bike.status];
              return (
                <li key={bike.id} className="campus-panel flex items-center justify-between gap-3 p-3.5 sm:p-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-campus-ink">{bike.code}</span>
                      <span className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="truncate text-xs text-campus-muted">
                      {bike.vehicleType} · {bike.color} · {bike.parkingZoneLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="campus-button min-h-9 shrink-0 px-3.5 text-xs"
                    disabled={bike.status !== "available" || Boolean(activeRecord) || busyId === bike.id}
                    onClick={() => void handleBorrow(bike)}
                  >
                    {busyId === bike.id ? "借出中…" : activeRecord ? "已借1辆" : bike.status === "available" ? "借用" : meta.label}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {records.length > 0 && (
          <section className="inset-group" aria-labelledby="borrow-history-heading">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 id="borrow-history-heading" className="text-xs font-semibold text-campus-muted">
                {role === "admin" ? "全校借还记录" : "我的借还记录"}（{records.length}）
              </h2>
            </div>
            <ul className="divide-y divide-slate-100">
              {records.slice(0, 10).map((r) => (
                <li key={r.id} className="inset-row">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-campus-ink">
                      {r.bikeCode} · {r.fromZoneLabel}{r.toZoneLabel ? ` → ${r.toZoneLabel}` : ""}
                    </p>
                    <p className="text-xs text-campus-muted tabular-nums">
                      借：{formatTime(r.borrowedAt)}{r.returnedAt ? ` · 还：${formatTime(r.returnedAt)}` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${r.status === "active" ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-600"}`}>
                    {r.status === "active" ? "借用中" : "已归还"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
