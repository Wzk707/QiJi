"use client";

import { useEffect, useState } from "react";
import { GovernanceNav } from "./management-layout";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDemoRole } from "./demo-shell";
import { BikePhoto } from "./bike-photo";
import { ConfirmDialog } from "./confirm-dialog";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { CAMPUS_PLACES, CAMPUS_ZONES, campusPlace } from "@/types/api";
import { announcement, campusDate, source, type Batch, type Relocation } from "@/types/relocation";

function Rows({list}:{list:Relocation[]}) {
  return <div className="divide-y divide-campus-line">
    {list.map(r=><Link key={r.id} href={"/moves/"+r.id} className="flex items-center justify-between gap-3 py-4 hover:text-campus-brand">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-xs text-campus-muted">{campusDate(r.movedAt).replace("T"," ")} · {campusPlace(r.placeId)?.zone} · {r.count} 辆</p>
        <strong className="mt-1 block">{r.ended?"已结束 · ":r.updatedAt?"已更正 · ":""}{source(r)}{!r.ended&&" → "+r.destination}</strong>
      </div><span aria-hidden="true">›</span></Link>)}
    {!list.length && <p className="py-5 text-sm text-campus-muted">未查到迁移公告</p>}
  </div>;
}

export function LatestMoves({ action }: { action?: "publish" | "find" }) {
  const [list,setList] = useState<Relocation[]>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/relocations",{cache:"no-store",signal:controller.signal}).then(async res=>{
      if(!res.ok) throw Error();
      setList((await res.json()).notices.slice(0,3));
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[]);
  return <section className="campus-panel px-4 pt-4">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h2 className="text-sm font-bold"><Link href="/moves">车辆迁移公告</Link></h2>
      <div className="flex items-center gap-4 text-xs font-semibold text-campus-brand">
        {action && <Link className="py-2 hover:underline" href={action === "publish" ? "/moves?new=1" : "/agent?service=lost"}>
          {action === "publish" ? "发布公告" : "查找车辆"}
        </Link>}
        <Link className="py-2 hover:underline" href="/moves">全部 ›</Link>
      </div>
    </div>
    {list?<Rows list={list}/>:<p className="py-4 text-sm">{failed?"暂时无法加载，请查看全部公告":"正在加载…"}</p>}
  </section>;
}

export function Moves({notices,place,compose,photo}:{notices:Relocation[];place?:string;compose:boolean;photo:boolean}) {
  const admin = useDemoRole()==="admin";
  const [zone,setZone] = useState("");
  const [origin,setOrigin] = useState<string>(campusPlace(place)?.id??"");
  const [date,setDate] = useState("");
  const [dest,setDest] = useState("");
  const visible = notices.filter(n=>(!zone||campusPlace(n.placeId)?.zone===zone)&&(!origin||n.placeId===origin)
    &&(!date||campusDate(n.movedAt).startsWith(date))&&n.destination.includes(dest.trim()));
  return <main id="campus-content" className="campus-width space-y-4 py-4">
    {admin && <GovernanceNav current="moves"/>}
    <header className="flex flex-wrap items-end justify-between gap-3 pt-1">
      <div className="space-y-1">
        <h1 className="campus-page-title">车辆迁移公告</h1>
        <p className="campus-page-desc">按地点、日期或现场照片，快速查找集中迁移车辆的暂存去向</p>
      </div>
      {(admin||notices.length>0||photo)&&<Link className="campus-button text-sm" href={compose||photo?"/moves":admin?"/moves?new=1":"/moves?photo=1"}>
        {compose||photo?"全部公告":admin?"发布公告":"用照片找车"}</Link>}
    </header>
    {admin&&compose?<Composer notices={notices}/>:!notices.length?<section className="campus-panel space-y-3 p-6">
      <h2 className="font-bold">暂无迁移公告</h2>
      <Link href="/archive" className="block text-campus-brand">查看挪车提醒 ›</Link>
      <p className="text-sm text-campus-muted">找不到车时，可联系校园管理部门。</p>
    </section>:photo?<SearchPhoto/>:<>
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select className="campus-control min-w-0" aria-label="原校区" value={zone} onChange={e=>{setZone(e.target.value);setOrigin("");}}>
          <option value="">全部校区</option>{CAMPUS_ZONES.map(z=><option key={z}>{z}</option>)}</select>
        <select className="campus-control min-w-0" aria-label="原停放地点" value={origin} onChange={e=>setOrigin(e.target.value)}>
          <option value="">全部原地点</option>{CAMPUS_PLACES.filter(p=>!zone||p.zone===zone).map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select>
        <input className="campus-control min-w-0" aria-label="迁移日期" type="date" value={date} onChange={e=>setDate(e.target.value)}/>
        <input className="campus-control min-w-0" aria-label="暂存点" placeholder="搜索暂存点" value={dest} onChange={e=>setDest(e.target.value)}/>
      </section>
      <div className="flex justify-between text-sm text-campus-muted">共 {visible.length} 批
        <button onClick={()=>{setDate("");setZone("");setOrigin("");setDest("");}}>清空筛选</button></div>
      <section className="campus-panel px-4"><Rows list={visible}/></section>
    </>}
  </main>;
}

function SearchPhoto() {
  const [result,setResult] = useState<Awaited<ReturnType<typeof campusApi.searchRelocation>>>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function search(file:File) {
    setBusy(true); setResult(undefined); setMessage("正在对比近 90 天现场照片…");
    try {
      const data = await campusApi.searchRelocation(await preparePhoto(file));
      setResult(data);
      setMessage(data.online?"已检索 "+data.indexed+" / "+data.total+" 批。请核对车辆细节。":
        "当前仅支持相同照片，可按地点和日期查询。");
    } catch(e){setMessage(getErrorMessage(e));}finally{setBusy(false);}
  }
  return <section className="campus-panel space-y-4 p-4">
    <label className="block font-semibold">上传自行车照片<input type="file" disabled={busy} className="mt-3 block w-full text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-campus-soft file:px-3.5 file:py-2.5 file:font-semibold file:text-campus-brand" accept={supportedPhotos.join(",")} onChange={e=>{
      const file=e.target.files?.[0];e.target.value="";if(file)void search(file);
    }}/></label>
    <p role="status" className="text-sm text-campus-muted">{message}</p>
    {result?.results.map(r=><Link className="block border-t border-campus-line py-3 font-semibold [overflow-wrap:anywhere]" key={r.id} href={"/moves/"+r.id+"#scene-"+r.index}>
      {r.ended?"已结束 · ":r.updatedAt?"已更正 · ":""}{source(r)}{!r.ended&&" → "+r.destination}<span className="block text-sm text-campus-brand">{campusDate(r.movedAt).slice(0,10)} · 查看相似现场 ›</span>
    </Link>)}
    {result&&!result.results.length&&<Link className="block text-campus-brand" href="/moves">未找到相似照片，按地点查询 ›</Link>}
  </section>;
}

function Composer({notices}:{notices:Relocation[]}) {
  const [placeId,setPlace]=useState("");
  const [tickets,setTickets]=useState<import("@/types/bike").PublicViolation[]>([]);
  const [selected,select]=useState<string[]>([]);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const c=new AbortController();
    campusApi.violations(c.signal).then(r=>setTickets(r.violations.filter(t=>t.status!=="resolved"))).catch(()=>{if(!c.signal.aborted)setFailed(true);});
    return ()=>c.abort();
  },[]);
  const candidates=tickets.filter(t=>t.campusPlaceId===placeId);

  const router = useRouter();
  const [images,setImages] = useState<string[][]>([[],[]]);
  const [draft,setDraft] = useState<Batch>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [time,setTime] = useState("");
  useEffect(()=>{const timer=setTimeout(()=>setTime(campusDate(new Date().toISOString())),0);return ()=>clearTimeout(timer);},[]);
  async function add(files:File[],i:number) {
    if(images[i].length+files.length>3){setError("每组最多三张照片。");return;}
    setBusy(true);setError("");
    try{
      const urls = await Promise.all(files.map(preparePhoto));
      setImages(old=>old.map((a,j)=>j===i?[...a,...urls]:a));
    } catch {setError("无法读取照片，请重新选择。");}finally{setBusy(false);}
  }
  async function publish() {
    if(!draft||busy)return;
    setBusy(true);setError("");
    try{
      const saved=await campusApi.publishRelocation({...draft,ticketIds:selected,before:images[0],after:images[1]});
      router.replace("/moves/"+saved.id);
      router.refresh();
    } catch(e){setBusy(false);setError(getErrorMessage(e));}
  }
  return <form className="campus-panel space-y-4 p-4 text-sm" onSubmit={event=>{
    event.preventDefault(); if(busy||draft)return;
    if(images.some(a=>!a.length)){setError("迁移前后请各附至少一张照片。");return;}
    const form=new FormData(event.currentTarget);
    const val=(key:string)=>String(form.get(key)??"").trim();
    const date = new Date(time+"+08:00");
    if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()){setError("请核对实际迁移时间。");return;}
    setError("");
    setDraft({placeId:val("place"),detail:val("detail"),destination:val("destination"),reason:val("reason"),count:Number(val("count")),movedAt:date.toISOString()});
  }}>
    <fieldset disabled={busy||!!draft} className={draft?"hidden":"grid grid-cols-1 gap-4 sm:grid-cols-2"}>
      <label>原停放地点<select name="place" required value={placeId} onChange={e=>{setPlace(e.target.value);select([]);}} className="campus-control mt-1">
        <option value="">选择校区与建筑</option>{CAMPUS_ZONES.map(z=><optgroup label={z} key={z}>
          {CAMPUS_PLACES.filter(p=>p.zone===z).map(p=><option value={p.id} key={p.id}>{p.label}</option>)}</optgroup>)}</select></label>
      <label>具体位置<input name="detail" maxLength={60} className="campus-control mt-1" placeholder="如南门台阶旁"/></label>
      <label>暂存地点<input name="destination" list="recent-destinations" required maxLength={80} className="campus-control mt-1" placeholder="取车位置"/></label>
      <datalist id="recent-destinations">{[...new Set(notices.filter(n=>!n.ended).map(n=>n.destination))].map(d=><option key={d} value={d}/>)}</datalist>
      <label>迁移数量<input name="count" type="number" required min={1} max={9999} className="campus-control mt-1"/></label>
      <label>迁移时间（北京时间）<input type="datetime-local" value={time} onChange={e=>setTime(e.target.value)} required className="campus-control mt-1"/></label>
      <label>迁移原因<input name="reason" required maxLength={100} className="campus-control mt-1" placeholder="如占用消防通道"/></label>
    </fieldset>
    {failed&&<p role="alert">工单加载失败，请刷新后关联。</p>}
    {candidates.length>0&&<fieldset disabled={busy||!!draft} className="divide-y divide-campus-line">
      <legend className="font-bold">已核实并同时结案（{selected.length}）</legend>
      {candidates.filter(t=>!draft||selected.includes(t.id)).map(t=><label className="flex items-center gap-3 py-3" key={t.id}>
        <input type="checkbox" checked={selected.includes(t.id)} onChange={e=>select(e.target.checked?[...selected,t.id]:selected.filter(id=>id!==t.id))}/>
        {t.imageUrl&&<BikePhoto src={t.imageUrl} alt="现场" width={76} height={60} className="w-16 rounded"/>}
        <span className="min-w-0 [overflow-wrap:anywhere]">{t.locationLabel} · {t.violationType} · {campusDate(t.createdAt).replace("T"," ")}<br/>{t.description}</span>
      </label>)}
    </fieldset>}
    {draft&&<div className="space-y-2 [overflow-wrap:anywhere]"><h2 className="font-bold">公告预览</h2><p className="leading-7">{announcement(draft)}</p></div>}
    {images.map((group,i)=><div key={i}><label className="block font-semibold">{i?"迁移后":"迁移前"}现场照片
      {!draft&&<input type="file" multiple disabled={busy} className="mt-2 block w-full file:mr-2 file:rounded-lg file:bg-campus-soft file:p-3 file:text-campus-ink" accept={supportedPhotos.join(",")} onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";void add(files,i);
      }}/>}</label>
      <div className="mt-2 grid grid-cols-3 gap-2">{group.map((src,n)=><div key={n}>
        <BikePhoto src={src} width={320} height={240} alt={"现场照片 "+(n+1)} className="w-full rounded-lg"/>
        {!draft&&<button type="button" disabled={busy} className="py-2" onClick={()=>setImages(old=>old.map((a,j)=>j===i?a.filter((_,k)=>k!==n):a))}>移除</button>}
      </div>)}</div></div>)}
    <p className="text-campus-muted">每组 1–3 张。公开照片请避开人脸、车架号和联系方式。</p>
    {error&&<p role="alert" className="text-[#ff9aa2]">{error}</p>}
    {draft?<div className="flex justify-between"><button type="button" disabled={busy} onClick={()=>setDraft(undefined)}>返回修改</button>
      <button type="button" className="campus-button" disabled={busy} onClick={()=>void publish()}>{busy?"发布中…":"确认发布"}</button></div>:
      <button className="campus-button w-full" disabled={busy}>预览公告</button>}
  </form>;
}

export function ManageBatch({batch}:{batch:Relocation}){
  const admin=useDemoRole()==="admin";
  const router=useRouter();
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [pendingChange,setPendingChange]=useState<{action:"correct"|"end"|"withdraw";form?:FormData}>();
  const changeCopy={
    correct:{title:"更正公告",description:"确认保存更正内容？公告将保留「已更正」记录，并向学生展示最新信息。",confirmLabel:"确认更正"},
    end:{title:"结束批次",description:"确认结束本批次？结束后将停止取车提示，学生不能再按该公告前往取车。",confirmLabel:"确认结束"},
    withdraw:{title:"撤回公告",description:"确认撤回公告？已处理工单不会自动重开，撤回后学生将不再看到该公告。",confirmLabel:"确认撤回"},
  } as const;
  async function change(action:"correct"|"end"|"withdraw",form?:FormData){
    if(busy) return;
    setBusy(true);
    try{
      await campusApi.changeBatch({id:batch.id,action,revision:batch.updatedAt??batch.publishedAt,
        reason:String(form?.get("reason")??batch.reason),destination:String(form?.get("destination")??batch.destination),
        count:Number(form?.get("count")??batch.count)});
      setEditing(false);setError("");
      if(action==="withdraw")router.replace("/moves");
      router.refresh();
    }catch(e){setError(getErrorMessage(e));}finally{setBusy(false);}
  }
  if(!admin)return null;
  const copy=pendingChange?changeCopy[pendingChange.action]:changeCopy.correct;
  return <>
    <div className="space-y-3 border-y border-campus-line py-3 text-sm">
      <div className="flex flex-wrap gap-4 font-semibold text-campus-brand">
        {!batch.ended&&<><button disabled={busy} onClick={()=>setEditing(!editing)}>{editing?"取消":"更正公告"}</button>
        <button disabled={busy} onClick={()=>setPendingChange({action:"end"})}>结束批次</button></>}
        <button className="text-[#ff9aa2]" disabled={busy} onClick={()=>setPendingChange({action:"withdraw"})}>撤回公告</button>
      </div>
      {editing&&<form className="grid gap-3" onSubmit={e=>{e.preventDefault();setPendingChange({action:"correct",form:new FormData(e.currentTarget)});}}>
        <label>暂存地点<input name="destination" className="campus-control" required maxLength={80} defaultValue={batch.destination}/></label>
        <label>迁移数量<input type="number" name="count" className="campus-control" required min={1} max={9999} defaultValue={batch.count}/></label>
        <label>原因<input name="reason" className="campus-control" required maxLength={100} defaultValue={batch.reason}/></label>
        <button className="campus-button" disabled={busy}>确认更正</button>
      </form>}
      {error&&<p role="alert">{error}</p>}
    </div>
    <ConfirmDialog
      open={Boolean(pendingChange)}
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirmLabel}
      tone={pendingChange?.action==="withdraw"?"danger":"primary"}
      busy={busy}
      onCancel={()=>{if(!busy)setPendingChange(undefined);}}
      onConfirm={()=>{
        const pending=pendingChange;
        if(!pending||busy)return;
        setPendingChange(undefined);
        void change(pending.action,pending.form);
      }}
    />
  </>;
}
