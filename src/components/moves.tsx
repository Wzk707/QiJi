"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDemoRole } from "./demo-shell";
import { BikePhoto } from "./bike-photo";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { CAMPUS_PLACES, CAMPUS_ZONES, campusPlace } from "@/types/api";
import { announcement, campusDate, source, type Batch, type Relocation } from "@/types/relocation";

function Rows({list}:{list:Relocation[]}) {
  return <div className="divide-y divide-campus-line">
    {list.map(r=><Link key={r.id} href={"/moves/"+r.id} className="flex items-center justify-between gap-3 py-4 hover:text-campus-brand">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-xs text-campus-muted">{campusDate(r.movedAt).replace("T"," ")} · {campusPlace(r.placeId)?.zone} · {r.count} 辆</p>
        <strong className="mt-1 block">{source(r)} → {r.destination}</strong>
      </div><span aria-hidden="true">›</span></Link>)}
    {!list.length && <p className="py-5 text-sm text-campus-muted">暂无符合条件的迁移公告</p>}
  </div>;
}

export function LatestMoves() {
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
    <Link href="/moves" className="flex items-center justify-between font-bold">车辆迁移公告<span className="text-sm text-campus-brand">全部 ›</span></Link>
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
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">车辆迁移公告</h1>
      <Link className="campus-button text-sm" href={compose||photo?"/moves":admin?"/moves?new=1":"/moves?photo=1"}>
        {compose||photo?"全部公告":admin?"发布公告":"用照片找车"}</Link>
    </header>
    {admin&&compose?<Composer/>:photo?<SearchPhoto/>:<>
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
      setMessage(data.online?"已检索 "+data.indexed+" / "+data.total+" 批。整张现场照片仅供比对，请核实车辆细节。":
        "当前仅可核对相同照片，请结合原停放地点及日期查阅公告。");
    } catch(e){setMessage(getErrorMessage(e));}finally{setBusy(false);}
  }
  return <section className="campus-panel space-y-4 p-4">
    <label className="block font-semibold">上传自行车照片<input type="file" disabled={busy} className="mt-3 block w-full text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-campus-soft file:px-3.5 file:py-2.5 file:font-semibold file:text-campus-brand" accept={supportedPhotos.join(",")} onChange={e=>{
      const file=e.target.files?.[0];e.target.value="";if(file)void search(file);
    }}/></label>
    <p role="status" className="text-sm text-campus-muted">{message}</p>
    {result?.results.map(r=><Link className="block border-t border-campus-line py-3 font-semibold [overflow-wrap:anywhere]" key={r.id} href={"/moves/"+r.id+"#scene-"+r.index}>
      {source(r)} → {r.destination}<span className="block text-sm text-campus-brand">{campusDate(r.movedAt).slice(0,10)} · 查看相似现场 ›</span>
    </Link>)}
    {result&&!result.results.length&&<Link className="block text-campus-brand" href="/moves">未找到相似照片，按地点查询 ›</Link>}
  </section>;
}

function Composer() {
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
      const saved=await campusApi.publishRelocation({...draft,before:images[0],after:images[1]});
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
      <label>原停放地点<select name="place" required defaultValue="" className="campus-control mt-1">
        <option value="">选择校区与建筑</option>{CAMPUS_ZONES.map(z=><optgroup label={z} key={z}>
          {CAMPUS_PLACES.filter(p=>p.zone===z).map(p=><option value={p.id} key={p.id}>{p.label}</option>)}</optgroup>)}</select></label>
      <label>具体位置<input name="detail" maxLength={60} className="campus-control mt-1" placeholder="如南门台阶旁"/></label>
      <label>暂存地点<input name="destination" required maxLength={80} className="campus-control mt-1" placeholder="填写实际取车位置"/></label>
      <label>迁移数量<input name="count" type="number" required min={1} max={9999} className="campus-control mt-1"/></label>
      <label>迁移时间（北京时间）<input type="datetime-local" value={time} onChange={e=>setTime(e.target.value)} required className="campus-control mt-1"/></label>
      <label>迁移原因<input name="reason" required maxLength={100} className="campus-control mt-1" placeholder="如占用消防通道"/></label>
    </fieldset>
    {draft&&<div className="space-y-2 [overflow-wrap:anywhere]"><h2 className="font-bold">公告预览</h2><p className="leading-7">{announcement(draft)}</p></div>}
    {images.map((group,i)=><div key={i}><label className="block font-semibold">{i?"迁移后":"迁移前"}现场照片
      {!draft&&<input type="file" multiple disabled={busy} className="mt-2 block w-full file:mr-2 file:rounded-lg file:bg-blue-50 file:p-3" accept={supportedPhotos.join(",")} onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";void add(files,i);
      }}/>}</label>
      <div className="mt-2 grid grid-cols-3 gap-2">{group.map((src,n)=><div key={n}>
        <BikePhoto src={src} width={320} height={240} alt={"现场照片 "+(n+1)} className="w-full rounded-lg"/>
        {!draft&&<button type="button" disabled={busy} className="py-2" onClick={()=>setImages(old=>old.map((a,j)=>j===i?a.filter((_,k)=>k!==n):a))}>移除</button>}
      </div>)}</div></div>)}
    <p className="text-campus-muted">公告公开可见，请避开人脸、车架号和联系方式。每组 1–3 张。</p>
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    {draft?<div className="flex justify-between"><button type="button" disabled={busy} onClick={()=>setDraft(undefined)}>返回修改</button>
      <button type="button" className="campus-button" disabled={busy} onClick={()=>void publish()}>{busy?"发布中…":"确认发布"}</button></div>:
      <button className="campus-button w-full" disabled={busy}>生成公告预览</button>}
  </form>;
}
