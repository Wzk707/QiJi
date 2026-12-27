"use client";

import Image from "next/image";
import { GovernanceNav } from "./management-layout";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { BikePhoto } from "./bike-photo";
import { ConfirmDialog } from "./confirm-dialog";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import {
  campusPlace, CAMPUS_PLACES, CAMPUS_ZONES,
  type CampusPlaceId, type CampusZone,
} from "@/types/api";
import {
  VIOLATION_TYPES,
  type OwnerBikeProfile, type ParkingZoneStat, type PublicViolation, type PublicZombie, type ViolationType, type ZombieStage,
} from "@/types/bike";
import { useDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

type Tab = "violations" | "zombies" | "zones";

function subscribeHash(onStoreChange: () => void) {
  window.addEventListener("hashchange", onStoreChange);
  return () => window.removeEventListener("hashchange", onStoreChange);
}
const getHashSnapshot = () => window.location.hash.slice(1);
const getHashServerSnapshot = () => "";

const VIOLATION_STATUS_META: Record<PublicViolation["status"], { label: string; cls: string }> = {
  pending: { label: "待处理", cls: "bg-campus-terra-soft text-campus-terra border-campus-terra-line" },
  notified: { label: "已通知挪车", cls: "bg-campus-terra-soft text-campus-terra border-campus-terra-line" },
  resolved: { label: "已结案", cls: "bg-campus-soft text-campus-brand border-campus-line" },
};

const ZOMBIE_STAGE_META: Record<ZombieStage, { label: string; next?: ZombieStage; nextLabel?: string; cls: string }> = {
  reported: { label: "待核查", next: "public_notice", nextLabel: "开始 7 天公示", cls: "bg-campus-terra-soft/60 text-campus-muted border-campus-line" },
  public_notice: { label: "公示中", next: "impounded", nextLabel: "移至暂存区", cls: "bg-campus-terra-soft text-campus-terra border-campus-terra-line" },
  impounded: { label: "已暂存待领", next: "cleared", nextLabel: "上报已清理", cls: "bg-campus-soft text-campus-brand border-campus-line" },
  cleared: { label: "已清理归档", cls: "bg-campus-soft text-campus-brand border-campus-line" },
};

export function BikesHub({ location, since, filter, initialTab = "violations", draft }: { location?:CampusPlaceId; since?:number; filter?:string; initialTab?: Tab; draft?: { place?: CampusPlaceId; type?: ViolationType; description?: string } }) {
  const role = useDemoRole();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [zoneFilter, setZoneFilter] = useState<CampusZone | "全部">("全部");
  const [zones, setZones] = useState<ParkingZoneStat[]>([]);
  const [violations, setViolations] = useState<PublicViolation[]>([]);
  const [zombies, setZombies] = useState<(PublicZombie & {early?:{reason:string;at:string;staff:string}})[]>([]);
  const [clock,setClock]=useState(0);
  useEffect(()=>{
    const timer=setInterval(()=>setClock(Date.now()),60000);
    return ()=>clearInterval(timer);
  },[]);
  const [allBikes, setAllBikes] = useState<OwnerBikeProfile[]>([]);
  const [notifyDraft, setNotifyDraft] = useState<{ violationId: string; bikeId: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string>();
  const [confirmState, setConfirmState] = useState<
    | { kind: "zombie"; id: string; stage: ZombieStage; title: string; description: string; confirmLabel: string; needsReason: boolean }
    | { kind: "merge"; id: string; duplicateId: string; title: string; description: string; confirmLabel: string }
  >();
  const [confirmReason, setConfirmReason] = useState("");
  const [refresh, setRefresh] = useState(0);

  // Violation form
  const [showVForm, setShowVForm] = useState(Boolean(draft));
  const [placeQuery,setPlaceQuery]=useState("");
  const [vPlaceId, setVPlaceId] = useState<CampusPlaceId | "">(draft?.place ?? "");
  const [vType, setVType] = useState<ViolationType>(draft?.type ?? "堵通道");
  const [vDesc, setVDesc] = useState(draft?.description ?? "");
  const [pairs, setPairs] = useState<import("@/types/service").Pair[]>([]);

  const [vPhoto, setVPhoto] = useState<string>();

  const vFileRef = useRef<HTMLInputElement>(null);

  // Zombie form
  const [showZForm, setShowZForm] = useState(false);
  const [zTitle, setZTitle] = useState("");
  const [zZone, setZZone] = useState<CampusZone>("西区");
  const [zPlaceId, setZPlaceId] = useState<CampusPlaceId>("linlu-8");
  const [zDetail, setZDetail] = useState("");
  const [zDesc, setZDesc] = useState("");
  const [zPhoto, setZPhoto] = useState<string>();
  const zFileRef = useRef<HTMLInputElement>(null);

  const activeHash = useSyncExternalStore(subscribeHash, getHashSnapshot, getHashServerSnapshot);
  useEffect(() => {
    if (!loading && activeHash) document.getElementById(activeHash)?.scrollIntoView({block:"center"});
  }, [loading, activeHash, tab]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [zRes, vRes, zbRes, bRes, suggestions] = await Promise.all([
          campusApi.parkingZones(controller.signal),
          role==="admin" ? campusApi.violations(controller.signal) : campusApi.myReports(controller.signal),
          campusApi.reviewedZombies(role,controller.signal),

          role === "admin" ? campusApi.bikes("admin", controller.signal).catch(() => ({ bikes: [] })) : Promise.resolve({ bikes: [] }),
          role === "admin" ? campusApi.duplicates(controller.signal).catch(() => ({pairs: []})) : Promise.resolve({pairs: []}),
        ]);
        if (controller.signal.aborted) return;
        setPairs(suggestions.pairs);
        setZones(zRes.zones);
        setViolations(vRes.violations);
        setClock(Date.now());
        setZombies(zbRes.zombies);
        setAllBikes(bRes.bikes);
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

  async function pickPhoto(file: File | undefined, target: "violation" | "zombie") {
    if (!file) return;
    setError("");
    try {
      const prepared = await preparePhoto(file);
      if (target === "violation") setVPhoto(prepared);
      else setZPhoto(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : "图片处理失败");
    }
  }

  async function submitViolation(event: FormEvent) {
    event.preventDefault();
    if (busyId) return;
    setBusyId("v-submit");
    setError("");
    setNotice("");
    try {
      await campusApi.createViolation({
        campusPlaceId: vPlaceId || undefined,

        violationType: vType,
        description: vDesc.trim() || undefined,
        imageUrl: vPhoto,
      }, role);
      setVPlaceId("");setPlaceQuery("");
      setVDesc("");
      setVPhoto(undefined);
      if (vFileRef.current) vFileRef.current.value = "";
      setShowVForm(false);
      setNotice("违停工单已提交，进入校园治理队列。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function updateViolation(id: string, action: "notify" | "resolve" | "merge" | "separate", linkedBikeId?: string, duplicateId?: string) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await campusApi.updateViolation(id, { action, linkedBikeId, duplicateId });
      setNotifyDraft(undefined);
      setNotice(action==="separate"?"已记录为独立事件。":action === "merge" ? "已合并，原上报人可继续查看处理进度。" : action === "notify" ? "已向核实车主发送定向挪车提醒。" : "该条违停工单已清理结案。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function submitZombie(event: FormEvent) {
    event.preventDefault();
    if (busyId) return;
    setBusyId("z-submit");
    setError("");
    setNotice("");
    try {
      await campusApi.createZombie({
        title: zTitle.trim(),
        campusPlaceId: zPlaceId,
        locationLabel: zDetail.trim() || undefined,
        description: zDesc.trim() || undefined,
        imageUrl: zPhoto,
      }, role);
      setZTitle("");
      setZDetail("");
      setZDesc("");
      setZPhoto(undefined);
      if (zFileRef.current) zFileRef.current.value = "";
      setShowZForm(false);
      setNotice("已登记疑似长期占位车辆，等待保卫处核查公示。");
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  async function advanceZombie(id: string, stage: ZombieStage, reason?: string) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await campusApi.updateZombie(id, stage, reason);
      setNotice(stage === "cleared"
        ? "已上报清理，该僵尸车已标记为已清理归档。"
        : `已更新状态为「${ZOMBIE_STAGE_META[stage].label}」。`);
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(undefined);
    }
  }

  function requestAdvanceZombie(id: string, stage: ZombieStage) {
    if (busyId) return;
    const record = zombies.find((z) => z.id === id);
    const nextLabel = record ? ZOMBIE_STAGE_META[record.stage].nextLabel ?? "确认推进" : "确认推进";
    if (!record) return;
    const needsReason = stage === "impounded" && !(Date.parse(record.noticeUntil ?? "") <= clock);
    setConfirmReason("");
    setConfirmState({
      kind: "zombie",
      id,
      stage,
      title: needsReason ? "提前暂存确认" : stage === "cleared" ? "上报已清理" : nextLabel,
      description: needsReason
        ? "公示期尚未到期或缺少截止日期。确需提前暂存，请填写原因，记录将留档保存。"
        : stage === "cleared"
          ? "确认已完成僵尸车清理？上报后数据库会将该车辆标记为已清理归档，状态不可回退。"
          : `确认将僵尸车推进至「${ZOMBIE_STAGE_META[stage].label}」阶段吗？`,
      confirmLabel: needsReason ? "确认提前暂存" : nextLabel,
      needsReason,
    });
  }

  function handleConfirm() {
    const current = confirmState;
    if (!current || busyId) return;
    if (current.kind === "merge") {
      setConfirmState(undefined);
      void updateViolation(current.id, "merge", undefined, current.duplicateId);
      return;
    }
    if (current.needsReason && !confirmReason.trim()) return;
    setConfirmState(undefined);
    void advanceZombie(current.id, current.stage, current.needsReason ? confirmReason.trim() : undefined);
  }

  const openViolations = violations.filter((v) => v.status !== "resolved").length;
  const admin=role==="admin";
  const scope=admin ? filter : undefined;
  const selectedPlace = admin ? campusPlace(location) : undefined;
  const locationQuery = selectedPlace ? "&place="+encodeURIComponent(selectedPlace.id)+(since?"&since="+since:"") : "";
  const filtered=violations.filter(v=>{
    if(selectedPlace && (v.campusPlaceId!==selectedPlace.id || (since && Date.parse(v.createdAt)<since))) return false;
    if(scope==="overdue") return v.status!=="resolved" && clock-Date.parse(v.createdAt)>=86400000;
    if(scope==="open") return v.status!=="resolved";
    if(scope==="pending" || scope==="notified" || scope==="resolved") return v.status===scope;
    return true;
  });
  const orderedZombies = zombies.filter(z=>{
    if(scope==="due") return z.stage==="public_notice" && !!z.noticeUntil && Date.parse(z.noticeUntil)<=clock;
    if(scope==="active") return z.stage!=="cleared";
    return scope!=="reported" || z.stage==="reported";
  }).sort((a,b)=>Number(a.stage==="cleared")-Number(b.stage==="cleared"));
  const choices=tab==="zombies"
    ? [["","全部"],["active","未清理"],["reported","待核查"],["due","公示到期"]]
    : [["","全部"],["open","未结"],["overdue","超时"],["pending","待处理"],["notified","已通知"],["resolved","已结案"]];
  const visibleZones = zoneFilter === "全部" ? zones : zones.filter((z) => z.zone === zoneFilter);

  const zPlaces = CAMPUS_PLACES.filter((p) => p.zone === zZone);

  return (
    <main id="campus-content" tabIndex={-1}>
      <div className="border-b border-campus-line bg-campus-panel">
        {admin ? <div className="campus-width pt-3">
          <h1 className="sr-only">{tab==="zones"?"停放区概览":"停放治理"}</h1>
          {tab==="zones" ? <Link className="inline-flex min-h-11 items-center text-campus-brand" href="/me">‹ 返回管理</Link> : <GovernanceNav current={tab}/>}
        </div> :
        <div className="campus-width pt-2">
          <div className="grid grid-cols-3 text-center text-xs font-semibold sm:inline-grid sm:w-auto sm:gap-6 sm:text-left" role="tablist" aria-label="治理模块">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "violations"}
              onClick={() => setTab("violations")}
              className={`border-b-2 py-2.5 transition-colors ${tab === "violations" ? "border-campus-brand text-campus-brand" : "border-transparent text-campus-muted hover:text-campus-ink"}`}
            >
              违停上报{openViolations > 0 ? ` (${openViolations})` : ""}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "zombies"}
              onClick={() => setTab("zombies")}
              className={`border-b-2 py-2.5 transition-colors ${tab === "zombies" ? "border-campus-brand text-campus-brand" : "border-transparent text-campus-muted hover:text-campus-ink"}`}
            >
              僵尸车上报
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "zones"}
              onClick={() => setTab("zones")}
              className={`border-b-2 py-2.5 transition-colors ${tab === "zones" ? "border-campus-brand text-campus-brand" : "border-transparent text-campus-muted hover:text-campus-ink"}`}
            >
              停放指引
            </button>
          </div>
        </div>}
      </div>

      <div className="campus-width space-y-4 py-4 pb-12 sm:py-6">
        {admin ? tab!=="zones" && <nav aria-label="状态筛选" className="flex justify-between gap-0.5 sm:justify-start sm:gap-2">
          {choices.map(([value,label])=><Link key={value} aria-current={(scope??"")===value?"page":undefined}
            href={"/bikes?tab="+tab+(value?"&filter="+value:"")+locationQuery}
            className="flex min-h-10 items-center whitespace-nowrap rounded-lg px-1.5 text-xs sm:px-3 sm:text-sm text-campus-muted aria-[current=page]:bg-campus-soft aria-[current=page]:text-campus-brand">{label}</Link>)}
        </nav> : <Link href="/moves" className="campus-panel flex items-center justify-between px-4 py-3.5 text-sm font-semibold text-campus-ink transition-colors hover:border-campus-brand/40">
          <span>车辆迁移公告</span>
          <span className="text-xs font-semibold text-campus-brand">查询去向 ›</span>
        </Link>}
        {selectedPlace && <div className="flex items-center justify-between gap-2 text-sm">
          <span>{selectedPlace.label}{since && " · "+new Date(since).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"})+" 起"}</span>
          <Link className="shrink-0 py-2 text-campus-brand" href="/bikes">清除筛选</Link>
        </div>}
        {error && <p role="alert" className="rounded-xl border border-[#6b2f38] bg-[#2b1a20] px-3.5 py-2.5 text-xs font-medium text-[#ff9aa2]">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-campus-line bg-campus-soft px-3.5 py-2.5 text-xs font-medium text-campus-brand">{notice}</p>}

        {loading && (
          <div className="campus-panel space-y-3 p-5" role="status">
            <div className="campus-skeleton h-5 w-32" />
            <div className="campus-skeleton h-16 w-full" />
          </div>
        )}

        {/* Tab 1: Violations Closed-Loop */}
        {!loading && tab === "violations" && (
          <section className="space-y-3.5" aria-label="违停治理">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-campus-ink">
                {role==="admin"?"违停工单 · "+filtered.length:"我的上报"}
              </h2>
              <button
                type="button"
                className={showVForm ? "campus-button campus-button--secondary min-h-9 px-3.5 text-xs" : "campus-button min-h-9 px-3.5 text-xs"}
                onClick={() => setShowVForm((v) => !v)}
              >
                {showVForm ? "收起" : "+ 违停随手拍"}
              </button>
            </div>

            {role === "admin" && !scope && pairs.map(pair => {
              const first = filtered.find(v => v.id === pair.primary);
              const second = filtered.find(v => v.id === pair.duplicate);
              if (!first || !second) return null;
              return <section key={pair.duplicate} className="campus-panel space-y-3 p-4">
                <h3 className="font-bold">疑似重复 · {first.violationType}</h3>
                <p className="text-xs text-campus-muted">{pair.reason}</p>
                <div className="grid grid-cols-2 gap-3">
                  {[first, second].map(v => <div key={v.id} className="min-w-0 text-xs space-y-1">
                    <BikePhoto src={v.imageUrl} alt="上报现场" width={320} height={200} className="h-32 w-full object-contain" />
                    <p>{formatCampusDate(v.createdAt)} · {v.locationLabel}</p><p>{v.description}</p>
                  </div>)}
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button className="campus-button campus-button--secondary" disabled={!!busyId} onClick={() => void updateViolation(first.id,"separate",undefined,second.id)}>分别处理</button>
                  <button className="campus-button" disabled={!!busyId} onClick={() => {
                    if (busyId) return;
                    setConfirmState({
                      kind: "merge", id: first.id, duplicateId: second.id,
                      title: "合并工单", confirmLabel: "确认合并",
                      description: "确认两条上报属于同一事件？合并后两份记录将统一处理，并保留上报次数。",
                    });
                  }}>合并工单</button>
                </div>
              </section>;
            })}
            {showVForm && (
              <form onSubmit={(e) => { void submitViolation(e); }} className="campus-panel space-y-3.5 p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="campus-button campus-button--secondary min-h-9 cursor-pointer px-3 text-xs">
                    添加现场照片
                    <input ref={vFileRef} type="file" accept={supportedPhotos.join(",")} className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0], "violation")} />
                  </label>
                  {vPhoto && <Image unoptimized src={vPhoto} alt="现场图" width={48} height={36} className="h-9 w-12 rounded-md border border-campus-line object-cover" />}
                </div>

                <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <legend className="mb-2 text-xs font-semibold text-campus-muted">违规情况</legend>
                  {VIOLATION_TYPES.map(t => (
                    <button key={t} type="button" aria-pressed={vType === t} onClick={() => setVType(t)}
                      className="min-h-11 rounded-xl border border-campus-line bg-campus-panel-soft text-sm font-semibold text-campus-ink transition-colors hover:bg-campus-bg aria-pressed:border-campus-brand aria-pressed:bg-campus-soft aria-pressed:text-campus-brand">{t}</button>
                  ))}
                </fieldset>
                <label htmlFor="report-place" className="grid min-w-0 gap-1 text-xs font-semibold text-campus-muted">
                  所在位置
                </label>
                  <input aria-label="搜索建筑" className="campus-control font-normal" placeholder="搜索建筑、宿舍或别名" value={placeQuery} onChange={e=>{setPlaceQuery(e.target.value);setVPlaceId("");}}/>
                <label><select id="report-place" aria-label="所在位置" required className="campus-control min-w-0 w-full font-normal" value={vPlaceId}
                    onChange={e => setVPlaceId(e.target.value as CampusPlaceId)}>
                    <option value="">选择地点</option>
                    {CAMPUS_ZONES.map(z => <optgroup key={z} label={z}>
                      {CAMPUS_PLACES.filter(p => p.zone === z && [p.label,p.zone,...p.aliases].some(t=>t.includes(placeQuery.trim()))).map(p => <option key={p.id} value={p.id}>{z} · {p.label}</option>)}
                    </optgroup>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-campus-muted">补充说明
                  <input className="campus-control font-normal" maxLength={260} value={vDesc} onChange={e => setVDesc(e.target.value)} placeholder="例如南门斜坡旁，两辆车挡住了入口" />
                </label>
                <div className="flex justify-end">
                  <button type="submit" className="campus-button min-h-9 px-4 text-xs" disabled={busyId === "v-submit"}>
                    {busyId === "v-submit" ? "提交中…" : "提交违停工单"}
                  </button>
                </div>
              </form>
            )}

            <ul className="space-y-2.5">
              {!filtered.length && <li className="py-8 text-center text-sm text-campus-muted">{role==="admin"?(scope||selectedPlace?"当前筛选无工单":"暂无违停工单"):"暂无违停上报"}</li>}
              {filtered.map((v) => {
                const meta = VIOLATION_STATUS_META[v.status];
                const selectingNotify = notifyDraft?.violationId === v.id;
                return (
                  <li id={v.id} key={v.id} className="campus-panel min-w-0 overflow-hidden space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-campus-soft px-2 py-0.5 text-[11px] font-bold text-campus-ink">{v.violationType}{(v.reportCount ?? 1) > 1 && " · " + v.reportCount + " 份上报"}</span>
                          <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}>{meta.label}</span>
                          <time className="text-[11px] text-campus-muted tabular-nums" dateTime={v.createdAt}>{formatCampusDate(v.createdAt)}</time>
                        </div>
                        <p className="break-words text-sm font-bold text-campus-ink">{v.locationLabel}</p>
                        {v.description && <p className="break-words text-xs text-campus-muted">{v.description}</p>}
                        {v.resolutionNote && <p className="break-words text-xs font-medium text-campus-brand">处理结果：{v.resolutionNote}</p>}
                      </div>
                      {v.imageUrl && (
                        <BikePhoto src={v.imageUrl} alt="现场图" width={72} height={54} compact className="h-14 w-18 shrink-0 rounded-lg border border-campus-line object-cover" />
                      )}
                    </div>

                    {role === "admin" && v.status !== "resolved" && (
                      <div className="min-w-0 space-y-2 border-t border-campus-line/70 pt-2.5">
                        {selectingNotify ? (
                          <div className="min-w-0 space-y-2 overflow-hidden rounded-lg border border-campus-terra-line bg-campus-terra-soft/70 p-3 text-xs">
                            <p className="break-words font-semibold text-campus-terra">请先核对车辆外观或二维码</p>
                            <select
                              aria-label="选择核实车辆"
                              className="campus-control w-full max-w-full min-w-0 bg-campus-panel-soft text-xs"
                              value={notifyDraft.bikeId}
                              onChange={(e) => setNotifyDraft({ violationId: v.id, bikeId: e.target.value })}
                            >
                              <option value="">选择登记车辆</option>
                              {allBikes.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.color} · {b.brand}（{b.maskedFrameNumber}）
                                </option>
                              ))}
                            </select>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                className="campus-button campus-button--secondary min-h-8 px-3 text-xs"
                                onClick={() => setNotifyDraft(undefined)}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                className="campus-button campus-button--primary-blue min-h-8 px-3 text-xs"
                                disabled={!notifyDraft.bikeId || busyId === v.id}
                                onClick={() => void updateViolation(v.id, "notify", notifyDraft.bikeId)}
                              >
                                {busyId === v.id ? "发送中…" : "确认发送挪车提醒"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {v.status === "pending" && (
                              <button
                                type="button"
                                className="campus-button campus-button--secondary min-h-8 px-3 text-xs"
                                disabled={busyId === v.id || allBikes.length === 0}
                                onClick={() => setNotifyDraft({ violationId: v.id, bikeId: "" })}
                              >
                                通知挪车
                              </button>
                            )}
                            <button
                              type="button"
                              className="campus-button campus-button--primary-blue min-h-8 px-3 text-xs"
                              disabled={busyId === v.id}
                              onClick={() => void updateViolation(v.id, "resolve")}
                            >
                              {busyId === v.id ? "处理中…" : "确认已清理"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Tab 2: Zombie Bike Lifecycle */}
        {!loading && tab === "zombies" && (
          <section className="space-y-3.5" aria-label="僵尸车专项清理">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-campus-ink">{role==="admin"?"僵尸车台账（"+orderedZombies.length+"）":"我的上报与校园公示"}</h2>
              <button type="button" className="campus-button min-h-9 px-3.5 text-xs" onClick={() => setShowZForm((v) => !v)}>
                {showZForm ? "收起上报" : "+ 上报僵尸车"}
              </button>
            </div>

            {showZForm && (
              <form onSubmit={(e) => { void submitZombie(e); }} className="campus-panel space-y-3 p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted sm:col-span-3">
                    车辆特征描述 *
                    <input className="campus-control font-normal" required maxLength={90} value={zTitle} onChange={(e) => setZTitle(e.target.value)} placeholder="如：黑色生锈山地车（轮胎干瘪、落灰严重）" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    校区
                    <select
                      className="campus-control font-normal"
                      value={zZone}
                      onChange={(e) => {
                        const next = e.target.value as CampusZone;
                        setZZone(next);
                        const first = CAMPUS_PLACES.find((p) => p.zone === next);
                        if (first) setZPlaceId(first.id);
                      }}
                    >
                      {CAMPUS_ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    停放点
                    <select className="campus-control font-normal" value={zPlaceId} onChange={(e) => setZPlaceId(e.target.value as CampusPlaceId)}>
                      {zPlaces.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                    详细位置
                    <input className="campus-control font-normal" maxLength={80} value={zDetail} onChange={(e) => setZDetail(e.target.value)} placeholder="如：最西端车棚角落" />
                  </label>
                </div>
                <label className="grid gap-1 text-xs font-semibold text-campus-muted">
                  占位说明
                  <input className="campus-control font-normal" maxLength={260} value={zDesc} onChange={(e) => setZDesc(e.target.value)} placeholder="如：超过 1 个月未挪动、无二维码档案" />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="campus-button campus-button--secondary min-h-9 cursor-pointer px-3 text-xs">
                    上传照片
                    <input ref={zFileRef} type="file" accept={supportedPhotos.join(",")} className="sr-only" onChange={(e) => void pickPhoto(e.target.files?.[0], "zombie")} />
                  </label>
                  {zPhoto && <Image unoptimized src={zPhoto} alt="预览" width={48} height={36} className="h-9 w-12 rounded-md border border-campus-line object-cover" />}
                  <button type="submit" className="campus-button ml-auto min-h-9 px-4 text-xs" disabled={busyId === "z-submit"}>
                    {busyId === "z-submit" ? "提交中…" : "提交排查"}
                  </button>
                </div>
              </form>
            )}

            <ul className="space-y-2.5">
              {!orderedZombies.length && <li className="py-6 text-center text-sm text-campus-muted">暂无记录</li>}
              {orderedZombies.map((z) => {
                const meta = ZOMBIE_STAGE_META[z.stage];
                const remaining=Math.ceil((Date.parse(z.noticeUntil??"")-clock)/86400000);
                const early=z.stage==="public_notice" && !(remaining<=0);
                return (
                  <li id={z.id} key={z.id} className="campus-panel min-w-0 overflow-hidden space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}>{meta.label}</span>
                          {z.stage === "public_notice" && z.noticeUntil && (
                            <span className="text-[11px] font-medium text-campus-terra">
                              公示截止 {formatCampusDate(z.noticeUntil)} · {remaining>0?"剩余 "+remaining+" 天":"已到期"}
                            </span>
                          )}
                        </div>
                        <h3 className="break-words text-sm font-bold text-campus-ink">{z.title}</h3>
                        <p className="break-words text-xs text-campus-muted">{z.locationLabel}</p>
                        {z.description && <p className="break-words text-xs text-campus-muted">{z.description}</p>}
                      </div>
                      {z.imageUrl && (
                        <BikePhoto src={z.imageUrl} alt={z.title} width={72} height={54} compact className="h-14 w-18 shrink-0 rounded-lg border border-campus-line object-cover" />
                      )}
                    </div>

                    {role==="admin" && z.early && <p className="break-words text-xs text-campus-muted">提前暂存 · {formatCampusDate(z.early.at)} · {z.early.staff} · {z.early.reason}</p>}
                    {role==="admin" && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-campus-line/70 pt-2.5 text-xs">
                      <div className="flex items-center gap-1.5 text-[11px] text-campus-muted">
                        <span className={z.stage === "reported" ? "font-bold text-campus-brand" : ""}>排查</span>
                        <span>→</span>
                        <span className={z.stage === "public_notice" ? "font-bold text-campus-brand" : ""}>公示</span>
                        <span>→</span>
                        <span className={z.stage === "impounded" ? "font-bold text-campus-brand" : ""}>暂存</span>
                        <span>→</span>
                        <span className={z.stage === "cleared" ? "font-bold text-campus-brand" : ""}>清理</span>
                      </div>
                      {role === "admin" && meta.next && (
                        <button
                          type="button"
                          className="campus-button campus-button--primary-blue min-h-8 px-3 text-xs"
                          disabled={busyId === z.id}
                          onClick={() => requestAdvanceZombie(z.id, meta.next!)}
                        >
                          {busyId === z.id ? "更新中…" : early ? "提前暂存" : meta.nextLabel}
                        </button>
                      )}
                    </div>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Tab 3: Parking Zones */}
        {!loading && tab === "zones" && (
          <section className="space-y-3.5" aria-label="停放区秩序">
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

            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleZones.map((zone) => {
                const badgeClass =
                  zone.pendingViolationsCount > 0
                    ? "bg-campus-terra-soft text-campus-terra border-campus-terra-line"
                    : "bg-campus-soft text-campus-brand border-campus-line";
                return (
                  <li id={zone.id} key={zone.id} data-active={activeHash === zone.id ? "true" : undefined} className="campus-panel flex flex-col justify-between gap-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold text-campus-brand">{zone.zone} · {zone.location}</span>
                        <h2 className="mt-0.5 text-sm font-bold text-campus-ink">{zone.name}</h2>
                      </div>
                      {role==="admin" && <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                        {zone.pendingViolationsCount > 0 ? `违停 ${zone.pendingViolationsCount}` : "无未结违停"}
                      </span>}
                    </div>
                    {role==="admin" && <dl className="grid grid-cols-2 gap-2 rounded-lg bg-campus-soft/50 px-3 py-2 text-center text-xs tabular-nums">
                      <div>
                        <dt className="text-[11px] text-campus-muted">累计违停</dt>
                        <dd className="font-bold text-campus-navy">{zone.totalViolationsCount} 单</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-campus-muted">待处理违停</dt>
                        <dd className="font-bold text-campus-danger">{zone.pendingViolationsCount} 条</dd>
                      </div>
                    </dl>}
                    <div className="flex items-center justify-between pt-0.5 text-xs">
                      <Link href={`/moves?place=${encodeURIComponent(zone.campusPlaceId??"")}`} className="font-semibold text-campus-brand hover:underline">
                        查迁移公告 ›
                      </Link>
                      <button
                        type="button"
                        className="font-medium text-campus-muted hover:text-campus-ink"
                        onClick={() => {

                          setPlaceQuery("");setVPlaceId(zone.campusPlaceId);
                          setShowVForm(true);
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
      </div>
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel}
        busy={Boolean(confirmState && confirmState.kind === "zombie" && busyId === confirmState.id)}
        confirmDisabled={Boolean(confirmState?.kind === "zombie" && confirmState.needsReason && !confirmReason.trim())}
        onCancel={() => setConfirmState(undefined)}
        onConfirm={handleConfirm}
      >
        {confirmState?.kind === "zombie" && confirmState.needsReason && (
          <label className="confirm-dialog__field">
            提前暂存原因
            <textarea
              className="campus-control font-normal"
              maxLength={180}
              value={confirmReason}
              onChange={(event) => setConfirmReason(event.target.value)}
              placeholder="请填写提前暂存原因（必填，将留档保存）"
            />
          </label>
        )}
      </ConfirmDialog>
    </main>
  );
}
