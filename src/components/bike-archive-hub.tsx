"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  CAMPUS_PLACES, CAMPUS_ZONES, ITEM_CATEGORIES,
  type CampusPlaceId, type CampusZone, type ItemCategory,
} from "@/types/api";
import type { OwnerBikeProfile } from "@/types/bike";
import { BikePhoto } from "./bike-photo";
import { BikeQrCode } from "./bike-qr-code";
import { useDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

export function BikeArchiveHub({demoMode}:{demoMode:boolean}) {
  const role = useDemoRole();
  const [bikes, setBikes] = useState<OwnerBikeProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [qrOpenId, setQrOpenId] = useState<string>();
  const [busyId, setBusyId] = useState<string>();
  const [refresh, setRefresh] = useState(0);

  // Registration form
  const [brand, setBrand] = useState("");
  const [vehicleType, setVehicleType] = useState<ItemCategory>("山地车");
  const [color, setColor] = useState("");
  const [frameNumber, setFrameNumber] = useState("");
  const [bikeZone, setBikeZone] = useState<CampusZone>("中区");
  const [bikePlaceId, setBikePlaceId] = useState<CampusPlaceId>("weizhuang-dining");
  const [matchScenes,setMatchScenes]=useState(false);
  const [bikePhoto, setBikePhoto] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({block:"center"});
  }, [loading]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await campusApi.bikes(role, controller.signal);
        if (controller.signal.aborted) return;
        setBikes(res.bikes);
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) setError(getErrorMessage(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [role, refresh]);

  const pendingMoves = bikes.flatMap((bike) =>
    (bike.messages ?? [])
      .filter((m) => m.kind === "move_request" && (!m.status || m.status === "pending"))
      .map((msg) => ({ bike, msg })),
  );

  async function pickPhoto(file?: File) {
    if (!file) return;
    setError("");
    try {
      setBikePhoto(await preparePhoto(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败");
    }
  }

  async function submitBike(event: FormEvent) {
    event.preventDefault();
    if (busyId) return;
    setBusyId("create");
    setError("");
    setNotice("");
    try {
      const { bike } = await campusApi.createBike({
        brand: brand.trim(),
        vehicleType,
        color: color.trim(),
        frameNumber: frameNumber.trim(),
        parkingZoneId: bikePlaceId,
        imageUrl: bikePhoto,matchScenes:Boolean(bikePhoto&&matchScenes),
      }, role);
      setBrand("");
      setColor("");
      setFrameNumber("");
      setBikePhoto(undefined);setMatchScenes(false);
      if (fileRef.current) fileRef.current.value = "";
      setShowAdd(false);
      setQrOpenId(bike.id);
      setNotice(matchScenes&&!bike.sceneReady?"档案已生成，照片比对暂不可用。仍可接收关联工单提醒。":"车辆电子档案已生成，可保存专属二维码贴纸。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function confirmMoved(bikeId: string, messageId: string) {
    if (busyId) return;
    if(!window.confirm("确认已挪车？对应提醒和关联工单将关闭。"))return;
    setBusyId(messageId);
    setError("");
    setNotice("");
    try {
      await campusApi.handleBikeMessage(bikeId, messageId, role);
      setNotice("已确认挪车，关联提醒已关闭。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function removeBike(bikeId: string) {
    if (busyId) return;
    setBusyId(bikeId);
    setError("");
    try {
      await campusApi.deleteBike(bikeId, role);
      setNotice("已注销该车辆档案。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  const placeOptions = CAMPUS_PLACES.filter((p) => p.zone === bikeZone);

  return (
    <main id="campus-content" tabIndex={-1}>
      <section className="navy-band py-3.5 sm:py-4" aria-label="车辆电子档案">
        <div className="campus-width flex items-center justify-between gap-3">
          <h1 className="text-lg font-bold tracking-tight text-campus-ink sm:text-xl">
            {role === "admin" ? "全校车辆档案" : "我的车辆档案"}
          </h1>
          <button
            type="button"
            className={showAdd ? "campus-button campus-button--secondary min-h-9 px-3.5 text-xs" : "campus-button min-h-9 px-3.5 text-xs"}
            onClick={() => setShowAdd((v) => !v)}
          >
            {showAdd ? "收起表单" : "+ 登记车辆"}
          </button>
        </div>
      </section>

      <div className="campus-width space-y-4 py-4 pb-12 sm:py-6">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-sky-200 bg-campus-soft px-3.5 py-2.5 text-xs font-medium text-campus-brand">{notice}</p>}

        {/* Active Move Requests */}
        {pendingMoves.length > 0 && (
          <section className="campus-panel border-amber-300 bg-amber-50/70 p-4 space-y-2.5" aria-labelledby="archive-moves-heading">
            <h2 id="archive-moves-heading" className="text-sm font-bold text-amber-950">
              待处理挪车提醒（{pendingMoves.length}）
            </h2>
            <ul className="space-y-2">
              {pendingMoves.map(({ bike, msg }) => (
                <li key={msg.id} className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-white px-3.5 py-2.5 border border-amber-200/80">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-campus-ink">{bike.color} · {bike.brand}</p>
                    <p className="mt-0.5 text-xs text-slate-700">{msg.content}</p>
                  </div>
                  <button
                    type="button"
                    className="campus-button campus-button--primary-blue min-h-8 shrink-0 px-3 text-xs"
                    disabled={busyId === msg.id}
                    onClick={() => void confirmMoved(bike.id, msg.id)}
                  >
                    {busyId === msg.id ? "确认中…" : "我已挪走"}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Register Form */}
        {showAdd && (
          <form onSubmit={(e) => { void submitBike(e); }} className="campus-panel space-y-3.5 p-4 sm:p-5">
            <h2 className="text-sm font-bold text-campus-ink">登记自行车电子身份证</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                品牌与型号 *
                <input className="campus-control font-normal" required maxLength={60} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="如：捷安特 ATX 720" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                车型 *
                <select className="campus-control font-normal" value={vehicleType} onChange={(e) => setVehicleType(e.target.value as ItemCategory)}>
                  {ITEM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                车身颜色 *
                <input className="campus-control font-normal" required maxLength={30} value={color} onChange={(e) => setColor(e.target.value)} placeholder="如：白色 / 哑光黑" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                车架号（仅私密建档，扫码页不公开）*
                <input className="campus-control font-normal" required minLength={4} maxLength={40} value={frameNumber} onChange={(e) => setFrameNumber(e.target.value)} placeholder="至少 4 位编号" />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                常停校区
                <select
                  className="campus-control font-normal"
                  value={bikeZone}
                  onChange={(e) => {
                    const next = e.target.value as CampusZone;
                    setBikeZone(next);
                    const first = CAMPUS_PLACES.find((p) => p.zone === next);
                    if (first) setBikePlaceId(first.id);
                  }}
                >
                  {CAMPUS_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                常停区域
                <select className="campus-control font-normal" value={bikePlaceId} onChange={(e) => setBikePlaceId(e.target.value as CampusPlaceId)}>
                  {placeOptions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="campus-button campus-button--secondary min-h-9 cursor-pointer px-3 text-xs">
                上传车辆照片（选填）
                <input ref={fileRef} type="file" accept={supportedPhotos.join(",")} className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
              </label>
              {bikePhoto && <Image unoptimized src={bikePhoto} alt="预览" width={48} height={36} className="h-9 w-12 rounded-md object-cover border border-campus-line" />}
              {bikePhoto&&<label className="flex w-full items-center gap-2 text-sm"><input type="checkbox" checked={matchScenes} onChange={e=>setMatchScenes(e.target.checked)}/>允许百炼分析车辆照片，用于常停点相似车辆提醒</label>}
              <button type="submit" className="campus-button ml-auto min-h-9 px-4 text-xs" disabled={busyId === "create"}>
                {busyId === "create" ? "登记中…" : "生成档案与二维码"}
              </button>
            </div>
          </form>
        )}

        {/* Bike Cards */}
        {loading ? (
          <div className="campus-panel space-y-3 p-5" role="status">
            <div className="campus-skeleton h-5 w-32" />
            <div className="campus-skeleton h-20 w-full" />
          </div>
        ) : bikes.length === 0 ? (
          <div className="campus-panel p-8 text-center space-y-2.5">
            <p className="text-sm font-semibold text-campus-ink">还没有登记的自行车</p>
            <button type="button" className="campus-button min-h-9 px-4 text-xs" onClick={() => setShowAdd(true)}>
              登记第一辆车
            </button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {bikes.map((bike) => {
              const qrOpen = qrOpenId === bike.id;
              return (
                <li id={bike.id} key={bike.id} className="campus-panel flex min-w-0 flex-col gap-3 p-4">
                  <div className="flex items-center justify-between rounded-xl bg-campus-brand px-4 py-3 text-xs text-white"><strong>PTU · 车辆电子档案</strong><span className="font-mono">{bike.id.slice(-8).toUpperCase()}</span></div>
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="type-pill" data-type="found">{bike.vehicleType}</span>
                        <span className="truncate text-xs font-medium text-campus-muted">{bike.color}</span>
                      </div>
                      <h2 className="truncate text-base font-bold text-campus-ink" title={bike.brand}>{bike.brand}</h2>
                      <p className="text-xs text-campus-muted">
                        车架号：<code className="font-mono text-campus-ink">{bike.maskedFrameNumber}</code>
                      </p>
                      {bike.parkingZoneLabel && (
                        <p className="truncate text-xs text-campus-muted">常停：{bike.parkingZoneLabel}</p>
                      )}
                    </div>
                    {bike.imageUrl && (
                      <BikePhoto src={bike.imageUrl} alt={bike.brand} width={80} height={60} compact className="h-16 w-20 shrink-0 rounded-lg border border-campus-line object-cover" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      className="campus-button campus-button--secondary min-h-8 px-3 text-xs"
                      onClick={() => setQrOpenId(qrOpen ? undefined : bike.id)}
                    >
                      {qrOpen ? "收起二维码" : "二维码贴纸"}
                    </button>
                    <Link href={`/bikes/${encodeURIComponent(bike.id)}`} className="campus-button campus-button--secondary min-h-8 px-3 text-xs">
                      {demoMode?"模拟扫码挪车":"查看扫码页"} ›
                    </Link>
                    {role !== "admin" && <Link href="/agent?service=lost" className="campus-button campus-button--secondary min-h-8 px-3 text-xs">查迁移</Link>}
                    {!bike.id.startsWith("demo-") && (
                      <button
                        type="button"
                        className="ml-auto text-xs text-campus-muted hover:text-red-700"
                        disabled={busyId === bike.id}
                        onClick={() => void removeBike(bike.id)}
                      >
                        注销
                      </button>
                    )}
                  </div>

                  {qrOpen && <BikeQrCode bikeId={bike.id} label={`${bike.color} ${bike.brand}`} />}

                  {bike.messages.length > 0 && (
                    <div className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-xs">
                      <p className="font-semibold text-campus-muted">扫码记录（{bike.messages.length}）</p>
                      <ul className="space-y-1.5">
                        {bike.messages.slice(0, 3).map((m) => (
                          <li key={m.id} className="flex items-start justify-between gap-2">
                            <span className="text-slate-700">{m.content}</span>
                            <span className="shrink-0 text-[11px] text-campus-muted tabular-nums">
                              {m.kind === "move_request" && (!m.status || m.status === "pending") ? (
                                <button
                                  type="button"
                                  className="font-semibold text-campus-brand hover:underline"
                                  disabled={busyId === m.id}
                                  onClick={() => void confirmMoved(bike.id, m.id)}
                                >
                                  确认已挪车
                                </button>
                              ) : m.status === "admin_closed" ? (
                                "管理员已结案"
                              ) : m.kind==="move_request"?"已完成":formatCampusDate(m.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
