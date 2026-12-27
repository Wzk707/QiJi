"use client";

import { useEffect, useRef, useState } from "react";
import { campusApi } from "@/lib/api-client";
import type { Activity, FleetRecord } from "@/types/operations";

const stamp = (at:string) => new Date(at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
const month = (at:string) => new Date(Date.parse(at)+28800000).toISOString().slice(0,7);

function Timeline({events,grouped=false}:{events:Activity[];grouped?:boolean}) {
  return <ol>
    {events.map((e,i)=><li key={e.id}>
      {grouped && (!i || month(e.at)!==month(events[i-1].at)) &&
        <h3 className="mb-3 border-b border-campus-line py-2 text-xs font-bold text-campus-muted">{month(e.at)}</h3>}
      <div className="relative ml-1 border-l border-campus-line pb-4 pl-4">
        <span className="absolute -left-1 top-1.5 size-2 rounded-full bg-campus-brand"/>
        <time className="block text-xs tabular-nums text-campus-muted">{stamp(e.at)}</time>
        {e.steps.length===1 ? <p>{e.title}</p> :
          <details>
            <summary className="cursor-pointer py-1">{e.title} <span className="text-xs text-campus-brand">共 {e.steps.length} 步</span></summary>
            {e.steps.map((s,n)=><p key={n} className="py-1 text-xs text-campus-muted">{month(s.at).slice(0,4)}/{stamp(s.at)} · {s.title}</p>)}
          </details>}
      </div>
    </li>)}
  </ol>;
}

function HistoryList({bike,kind,days}:{bike:string;kind:string;days:string}) {
  const [events,setEvents]=useState<Activity[]>([]);
  const [total,setTotal]=useState(0);
  const [offset,setOffset]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    campusApi.bikeHistory(new URLSearchParams({bike,kind,days,offset:String(offset)}),controller.signal)
      .then(page=>{
        if(controller.signal.aborted) return;
        setEvents(old=>Array.from(new Map([...old,...page.events].map(e=>[e.id,e])).values()));
        setTotal(page.total);
      }).catch(()=>{if(!controller.signal.aborted)setError("记录加载失败");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[bike,kind,days,offset,retry]);
  return <>
    <Timeline events={events} grouped/>
    {loading ? <p role="status">正在加载…</p> : error ?
      <button className="campus-button" onClick={()=>{setError("");setLoading(true);setRetry(n=>n+1);}}>{error}，重试</button> :
      offset+20<total ? <button className="campus-button w-full" onClick={()=>{setLoading(true);setOffset(n=>n+20);}}>加载更多 · {events.length}/{total}</button> :
      <p className="text-center text-xs text-campus-muted">{events.length?"共 "+events.length+" 条":"暂无符合条件的动态"}</p>}
  </>;
}

export function BikeHistory({bike}:{bike:FleetRecord}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [days,setDays]=useState("0");
  const [kind,setKind]=useState("全部");
  return <>
    <dl className="grid grid-cols-3 divide-x divide-campus-line rounded-xl bg-campus-bg py-3 text-center">
      {(["违停","挪车","迁移"] as const).map((key,i)=><div key={key}>
        <dt className="text-xs text-campus-muted">{["违停记录","挪车提醒","集中迁移"][i]}</dt>
        <dd className="mt-1 text-lg font-bold tabular-nums">{bike.counts[key]}</dd>
      </div>)}
    </dl>
    <h3 className="my-3 font-semibold">最近动态</h3>
    <Timeline events={bike.events}/>
    <button className="min-h-11 w-full border-t border-campus-line font-semibold text-campus-brand"
      onClick={()=>{setOpen(true);dialog.current?.showModal();}}>查看全部 {bike.total} 条记录 ›</button>
    <dialog ref={dialog} aria-label="车辆历史" onClose={()=>setOpen(false)}
      className="m-auto w-[min(32rem,94vw)] rounded-2xl bg-campus-panel text-campus-ink backdrop:bg-[#09080d]/70">
      <header className="border-b border-campus-line px-4 pb-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate font-bold">{bike.name}</h2>
          <button className="min-h-11 shrink-0 text-campus-brand" onClick={()=>dialog.current?.close()}>关闭</button>
        </div>
        <p className="mb-3 break-all text-xs text-campus-muted">车辆编号 {bike.id}</p>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="时间范围" className="campus-control" value={days} onChange={e=>setDays(e.target.value)}>
            <option value="0">全部时间</option><option value="7">近7天</option><option value="30">近30天</option><option value="180">近180天</option>
          </select>
          <select aria-label="动态类型" className="campus-control" value={kind} onChange={e=>setKind(e.target.value)}>
            {["全部","违停","挪车","迁移","登记"].map(k=><option value={k} key={k}>{k==="全部"?"全部类型":k}</option>)}
          </select>
        </div>
      </header>
      <div key={days+kind} className="max-h-[55dvh] overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere]">
        {open && <HistoryList bike={bike.id} days={days} kind={kind}/>}
      </div>
    </dialog>
  </>;
}
