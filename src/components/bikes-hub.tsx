"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  CAMPUS_PLACES, CAMPUS_ZONES, ITEM_CATEGORIES,
  type CampusPlaceId, type CampusZone, type ItemCategory,
} from "@/types/api";
import {
  VIOLATION_TYPES,
  type OwnerBikeProfile, type ParkingViolation, type ParkingZoneStat, type ViolationType,
} from "@/types/bike";
import { BikeQrCode } from "./bike-qr-code";
import { CampusParkingMap } from "./campus-parking-map";
import { useDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

type Tab = "zones" | "archive" | "violations";

export function BikesHub({ initialTab = "zones" }: { initialTab?: Tab }) {
  const role = useDemoRole();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [zoneFilter, setZoneFilter] = useState<CampusZone | "全部">("全部");
  const [zones, setZones] = useState<ParkingZoneStat[]>([]);
  const [bikes, setBikes] = useState<OwnerBikeProfile[]>([]);
  const [violations, setViolations] = useState<ParkingViolation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Bike registration form
  const [showAddBike, setShowAddBike] = useState(false);
  const [brand, setBrand] = useState("");
  const [vehicleType, setVehicleType] = useState<ItemCategory>("山地车");
  const [color, setColor] = useState("");
  const [frameNumber, setFrameNumber] = useState("");
  const [bikeZone, setBikeZone] = useState<CampusZone>("中区");
  const [bikePlaceId, setBikePlaceId] = useState<CampusPlaceId>("weizhuang-dining");
  const [bikePhoto, setBikePhoto] = useState<string>();
  const [qrOpenId, setQrOpenId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const bikeFileRef = useRef<HTMLInputElement>(null);

  // Violation report form
  const [vZone, setVZone] = useState<CampusZone>("中区");
  const [vPlaceId, setVPlaceId] = useState<CampusPlaceId>("weizhuang-dining");
  const [vDetail, setVDetail] = useState("");
  const [vType, setVType] = useState<ViolationType>("堵通道");
  const [vDesc, setVDesc] = useState("");
  const [vPhoto, setVPhoto] = useState<string>();
  const vFileRef = useRef<HTMLInputElement>(null);

  const [refresh, setRefresh] = useState(0);
  const loadAll = useCallback(() => {
    setRefresh((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchAll() {
      try {
        const [zRes, bRes, vRes] = await Promise.all([
          campusApi.parkingZones(controller.signal),
          campusApi.bikes(role, controller.signal),
          campusApi.violations(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setZones(zRes.zones);
        setBikes(bRes.bikes);
        setViolations(vRes.violations);
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) setError(getErrorMessage(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchAll();
    return () => controller.abort();
  }, [role, refresh]);

  async function handlePhotoUpload(file: File | undefined, target: "bike" | "violation") {
    if (!file) return;
    setError("");
    try {
      const prepared = await preparePhoto(file);
      if (target === "bike") setBikePhoto(prepared);
      else setVPhoto(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败，请换一张。");
    }
  }

  async function submitBike(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { bike } = await campusApi.createBike({
        brand: brand.trim(),
        vehicleType,
        color: color.trim(),
        frameNumber: frameNumber.trim(),
        parkingZoneId: bikePlaceId,
        imageUrl: bikePhoto,
      }, role);
      setBikes((prev) => [bike, ...prev]);
      setBrand("");
      setColor("");
      setFrameNumber("");
      setBikePhoto(undefined);
      if (bikeFileRef.current) bikeFileRef.current.value = "";
      setShowAddBike(false);
      setQrOpenId(bike.id);
      setNotice("车辆档案已登记，已生成专属防隐私泄露二维码。");
      void loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBike(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await campusApi.deleteBike(id, role);
      setBikes((prev) => prev.filter((b) => b.id !== id));
      setNotice("车辆档案已移除。");
      void loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitViolation(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { violation } = await campusApi.createViolation({
        campusPlaceId: vPlaceId,
        locationLabel: vDetail.trim() || undefined,
        violationType: vType,
        description: vDesc.trim() || undefined,
        imageUrl: vPhoto,
      }, role);
      setViolations((prev) => [violation, ...prev]);
      setVDetail("");
      setVDesc("");
      setVPhoto(undefined);
      if (vFileRef.current) vFileRef.current.value = "";
      setNotice("违规停放已上报，已进入管理员处理列表。");
      void loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveViolation(id: string) {
    if (busy || role !== "admin") return;
    setBusy(true);
    setError("");
    try {
      const { violation } = await campusApi.resolveViolation(id);
      setViolations((prev) => prev.map((v) => (v.id === id ? violation : v)));
      setNotice("该条违规停放已标记为已处理。");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const visibleZones = zoneFilter === "全部" ? zones : zones.filter((z) => z.zone === zoneFilter);
  const pendingViolations = violations.filter((v) => v.status === "pending").length;

  return (
    <main id="campus-content" tabIndex={-1}>
      <section className="navy-band pt-2 pb-5 sm:pt-3 sm:pb-6" aria-label="车辆档案与停放管理">
        <div className="campus-width flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">停放与车辆档案</h1>
            <p className="mt-0.5 text-xs text-white/70">
              停车区容量监控 · 车辆专属二维码档案 · 违规停放上报
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/80 tabular-nums">
            <span className="rounded-md bg-white/12 px-2.5 py-1">档案 {bikes.length}</span>
            <span className="rounded-md bg-white/12 px-2.5 py-1">待处理违停 {pendingViolations}</span>
          </div>
        </div>
      </section>

      <div className="border-b border-campus-line bg-white">
        <div className="campus-width flex items-center justify-between gap-2 py-2.5">
          <div className="clean-tabs" role="tablist" aria-label="功能切换">
            <button type="button" role="tab" aria-selected={tab === "zones"} onClick={() => setTab("zones")}>
              停放区（{zones.length}）
            </button>
            <button type="button" role="tab" aria-selected={tab === "archive"} onClick={() => setTab("archive")}>
              车辆档案（{bikes.length}）
            </button>
            <button type="button" role="tab" aria-selected={tab === "violations"} onClick={() => setTab("violations")}>
              违规停放{pendingViolations > 0 ? `（${pendingViolations}）` : ""}
            </button>
          </div>
        </div>
      </div>

      <div className="campus-width space-y-4 py-4 pb-12 sm:py-6">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-sky-200 bg-campus-soft px-3.5 py-2.5 text-xs font-medium text-campus-brand">{notice}</p>}

        {loading && (
          <div className="campus-panel space-y-3 p-5" role="status">
            <div className="campus-skeleton h-5 w-32" />
            <div className="campus-skeleton h-4 w-2/3" />
            <div className="campus-skeleton h-4 w-1/2" />
          </div>
        )}

        {/* Tab 1: Parking Zones */}
        {!loading && tab === "zones" && (
          <section className="space-y-3.5" aria-label="校园停放区列表">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(["全部", ...CAMPUS_ZONES] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    className="clean-pill"
                    aria-pressed={zoneFilter === z}
                    onClick={() => setZoneFilter(z)}
                  >
                    {z}
                  </button>
                ))}
              </div>
              <span className="text-xs text-campus-muted">仅统计平台内真实登记、借还与上报记录</span>
            </div>

            <CampusParkingMap
              zones={visibleZones}
              onReportViolation={(zone) => {
                setVZone(zone.zone);
                setVPlaceId(zone.campusPlaceId);
                setTab("violations");
              }}
            />

            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleZones.map((zone) => {
                const badgeClass =
                  zone.pendingViolationsCount > 0
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-slate-50 text-slate-600 border-slate-200";
                return (
                  <li key={zone.id} className="campus-panel flex flex-col justify-between gap-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold text-campus-brand">{zone.zone} · {zone.location}</span>
                        <h2 className="mt-0.5 text-sm font-bold text-campus-ink">{zone.name}</h2>
                      </div>
                      <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                        {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "秩序正常"}
                      </span>
                    </div>
                    <dl className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-center text-xs tabular-nums">
                      <div>
                        <dt className="text-[11px] text-campus-muted">常停登记</dt>
                        <dd className="font-bold text-campus-navy">{zone.registeredCount}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-campus-muted">可借黄车</dt>
                        <dd className="font-bold text-amber-700">{zone.availableSharedCount}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-campus-muted">寻车动态</dt>
                        <dd className="font-bold text-campus-navy">{zone.openReportsCount}</dd>
                      </div>
                    </dl>
                    <div className="flex items-center justify-between pt-0.5 text-xs">
                      <Link href={`/find?campusPlaceId=${encodeURIComponent(zone.campusPlaceId)}`} className="font-semibold text-campus-brand hover:underline">
                        查看该区动态 ›
                      </Link>
                      <button
                        type="button"
                        className="text-campus-muted hover:text-campus-ink"
                        onClick={() => {
                          setVZone(zone.zone);
                          setVPlaceId(zone.campusPlaceId);
                          setTab("violations");
                        }}
                      >
                        上报违停
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Tab 2: Bike Archive & QR Code */}
        {!loading && tab === "archive" && (
          <section className="space-y-4" aria-label="车辆档案登记">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-campus-muted">
                登记车辆后生成专属二维码，扫码仅公开品牌颜色与留言入口，保护车主隐私。
              </p>
              <button
                type="button"
                className="campus-button campus-button--primary-blue min-h-9 px-3.5 text-xs"
                onClick={() => setShowAddBike((open) => !open)}
              >
                {showAddBike ? "收起表单" : "+ 登记新车辆"}
              </button>
            </div>

            {showAddBike && (
              <form onSubmit={(e) => { void submitBike(e); }} className="campus-panel space-y-3.5 p-4 sm:p-5">
                <h2 className="text-sm font-bold text-campus-ink">登记车辆档案</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>品牌型号 <span className="text-red-700">*</span></span>
                    <input className="campus-control font-normal" required maxLength={60} value={brand}
                      onChange={(e) => setBrand(e.target.value)} placeholder="如：捷安特 ATX 720 / 雅迪 DE2" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>车辆类型 <span className="text-red-700">*</span></span>
                    <select className="campus-control font-normal" value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as ItemCategory)}>
                      {ITEM_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>外观颜色 <span className="text-red-700">*</span></span>
                    <input className="campus-control font-normal" required maxLength={30} value={color}
                      onChange={(e) => setColor(e.target.value)} placeholder="如：白色 / 哑光黑" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>车架号（私密，绝不公开） <span className="text-red-700">*</span></span>
                    <input className="campus-control font-normal" required minLength={4} maxLength={40} value={frameNumber}
                      onChange={(e) => setFrameNumber(e.target.value)} placeholder="完整车架号或后四位" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>常用校区</span>
                    <select className="campus-control font-normal" value={bikeZone}
                      onChange={(e) => {
                        const next = e.target.value as CampusZone;
                        setBikeZone(next);
                        const first = CAMPUS_PLACES.find((p) => p.zone === next);
                        if (first) setBikePlaceId(first.id);
                      }}>
                      {CAMPUS_ZONES.map((z) => <option key={z}>{z}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    <span>常用停放区</span>
                    <select className="campus-control font-normal" value={bikePlaceId}
                      onChange={(e) => setBikePlaceId(e.target.value as CampusPlaceId)}>
                      {CAMPUS_PLACES.filter((p) => p.zone === bikeZone).map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="clean-pill cursor-pointer">
                    {bikePhoto ? "更换车辆照片" : "上传车辆照片（选填）"}
                    <input ref={bikeFileRef} type="file" accept={supportedPhotos.join(",")} className="sr-only"
                      onChange={(e) => { void handlePhotoUpload(e.target.files?.[0], "bike"); }} />
                  </label>
                  {bikePhoto && (
                    <Image unoptimized src={bikePhoto} alt="车辆预览" width={56} height={56} className="size-14 rounded-lg border border-campus-line object-cover" />
                  )}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs" onClick={() => setShowAddBike(false)}>
                    取消
                  </button>
                  <button type="submit" className="campus-button min-h-9 px-4 text-xs" disabled={busy}>
                    {busy ? "登记中…" : "确认登记并生成二维码"}
                  </button>
                </div>
              </form>
            )}

            {bikes.length > 0 ? (
              <ul className="grid gap-3.5 md:grid-cols-2">
                {bikes.map((bike) => {
                  const qrOpen = qrOpenId === bike.id;
                  return (
                    <li key={bike.id} className="campus-panel space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          {bike.imageUrl ? (
                            <Image unoptimized src={bike.imageUrl} alt={bike.brand} width={60} height={60} className="size-15 shrink-0 rounded-lg border border-campus-line object-cover" />
                          ) : (
                            <div className="grid size-15 shrink-0 place-items-center rounded-lg bg-campus-soft text-xs font-bold text-campus-brand">
                              {bike.vehicleType}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-campus-ink">{bike.color} · {bike.brand}</h3>
                            <p className="mt-0.5 text-xs text-campus-muted">
                              车架号（私密）：<span className="font-mono">{bike.maskedFrameNumber}</span>
                            </p>
                            {bike.parkingZoneLabel && (
                              <p className="mt-0.5 truncate text-xs text-campus-muted">常用停放：{bike.parkingZoneLabel}</p>
                            )}
                          </div>
                        </div>
                        <span className="status-tag" data-status="open">{bike.vehicleType}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="campus-button campus-button--primary-blue min-h-8 px-3 text-xs"
                          onClick={() => setQrOpenId(qrOpen ? undefined : bike.id)}
                        >
                          {qrOpen ? "收起二维码" : "专属二维码"}
                        </button>
                        <Link href={`/bikes/${encodeURIComponent(bike.id)}`} className="campus-button campus-button--secondary min-h-8 px-3 text-xs">
                          查看公开页
                        </Link>
                        {bike.id !== "demo-bike-giant-01" && (
                          <button
                            type="button"
                            className="ml-auto text-xs text-campus-muted hover:text-red-700"
                            disabled={busy}
                            onClick={() => { void handleDeleteBike(bike.id); }}
                          >
                            删除档案
                          </button>
                        )}
                      </div>

                      {qrOpen && <BikeQrCode bikeId={bike.id} label={`${bike.color}${bike.brand}`} />}

                      {bike.messages.length > 0 && (
                        <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                          <p className="text-xs font-semibold text-campus-muted">扫码留言（{bike.messages.length}）</p>
                          <ul className="space-y-1.5">
                            {bike.messages.slice(0, 4).map((msg) => (
                              <li key={msg.id} className="flex items-baseline justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                                <span className="text-campus-ink">{msg.content}</span>
                                <time className="shrink-0 text-[11px] text-campus-muted tabular-nums">{formatCampusDate(msg.createdAt)}</time>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="campus-panel p-6 text-center text-sm text-campus-muted">
                暂未登记车辆档案，点击上方「+ 登记新车辆」即可生成专属二维码。
              </div>
            )}
          </section>
        )}

        {/* Tab 3: Violation Reporting & Admin Processing */}
        {!loading && tab === "violations" && (
          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-start" aria-label="违规停放上报与处理">
            <form onSubmit={(e) => { void submitViolation(e); }} className="campus-panel space-y-3.5 p-4 sm:p-5">
              <h2 className="text-sm font-bold text-campus-ink">上报违规停放</h2>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                  <span>校区</span>
                  <select className="campus-control font-normal" value={vZone}
                    onChange={(e) => {
                      const next = e.target.value as CampusZone;
                      setVZone(next);
                      const first = CAMPUS_PLACES.find((p) => p.zone === next);
                      if (first) setVPlaceId(first.id);
                    }}>
                    {CAMPUS_ZONES.map((z) => <option key={z}>{z}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                  <span>违规类型 <span className="text-red-700">*</span></span>
                  <select className="campus-control font-normal" value={vType}
                    onChange={(e) => setVType(e.target.value as ViolationType)}>
                    {VIOLATION_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
              </div>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                <span>地点 / 建筑</span>
                <select className="campus-control font-normal" value={vPlaceId}
                  onChange={(e) => setVPlaceId(e.target.value as CampusPlaceId)}>
                  {CAMPUS_PLACES.filter((p) => p.zone === vZone).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                <span>具体位置补充（选填）</span>
                <input className="campus-control font-normal" maxLength={100} value={vDetail}
                  onChange={(e) => setVDetail(e.target.value)} placeholder="如：南门斜坡消防栓旁" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                <span>情况说明（选填）</span>
                <textarea className="campus-control font-normal" rows={2} maxLength={300} value={vDesc}
                  onChange={(e) => setVDesc(e.target.value)} placeholder="简述车辆特征或阻碍情况" />
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="clean-pill cursor-pointer">
                  {vPhoto ? "更换现场照片" : "上传现场照片（选填）"}
                  <input ref={vFileRef} type="file" accept={supportedPhotos.join(",")} className="sr-only"
                    onChange={(e) => { void handlePhotoUpload(e.target.files?.[0], "violation"); }} />
                </label>
                {vPhoto && (
                  <Image unoptimized src={vPhoto} alt="违规停放现场" width={56} height={56} className="size-14 rounded-lg border border-campus-line object-cover" />
                )}
              </div>
              <button type="submit" className="campus-button w-full text-xs" disabled={busy}>
                {busy ? "提交中…" : "提交违规停放上报"}
              </button>
            </form>

            <div className="inset-group">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 className="text-xs font-semibold text-campus-muted">
                  违规停放处理列表（{violations.length}）
                </h2>
                {role !== "admin" && <span className="text-[11px] text-campus-muted">管理员视角可标记已处理</span>}
              </div>
              {violations.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {violations.map((v) => (
                    <li key={v.id} className="space-y-2 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${v.status === "resolved" ? "bg-slate-100 text-slate-500" : "bg-red-50 text-red-700"}`}>
                            {v.violationType}
                          </span>
                          <p className="truncate text-sm font-semibold text-campus-ink">{v.locationLabel}</p>
                        </div>
                        <span className="status-tag shrink-0" data-status={v.status === "resolved" ? "resolved" : "verifying"}>
                          {v.status === "resolved" ? "已处理" : "待处理"}
                        </span>
                      </div>
                      {v.description && <p className="text-xs text-slate-600">{v.description}</p>}
                      {v.imageUrl && (
                        <Image unoptimized src={v.imageUrl} alt="现场照片" width={160} height={110} className="max-h-28 w-auto rounded-lg border border-campus-line object-cover" />
                      )}
                      <div className="flex items-center justify-between text-[11px] text-campus-muted">
                        <time className="tabular-nums">{formatCampusDate(v.createdAt)}</time>
                        {role === "admin" && v.status === "pending" && (
                          <button
                            type="button"
                            className="font-semibold text-campus-brand hover:underline"
                            disabled={busy}
                            onClick={() => { void handleResolveViolation(v.id); }}
                          >
                            标记已处理
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-5 text-sm text-campus-muted">暂无违规停放记录</p>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
