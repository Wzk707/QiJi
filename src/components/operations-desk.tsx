"use client";

import { campusApi } from "@/lib/api-client";
import { BikePhoto } from "./bike-photo";
import { BikeHistory } from "./bike-history";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { exportMonthlyPdf } from "@/lib/monthly-pdf";
import { governanceReport } from "@/lib/governance-report";
import { expiredClaim, type Operations } from "@/types/operations";
import type { PatrolEvent } from "@/types/bike";
import { useDemoRole } from "./demo-shell";
import { useSearchParams } from "next/navigation";
import { GovernanceNav } from "./management-layout";

type Props = {view:"fleet"|"patrol"|"report"; suggested:string[]; previous:boolean};
const titles = { fleet:"全校车辆档案", patrol:"巡查任务", report:"治理月报" };
const verbs = {claim:"领取巡查",release:"退回队列",finish:"现场反馈"};
const time = (at:string) => new Date(at).toLocaleString("zh-CN",{ timeZone:"Asia/Shanghai", dateStyle:"short", timeStyle:"short" });
const field = "min-h-11 w-full rounded-xl border border-campus-line bg-campus-panel-soft px-3 text-sm";
const action = "min-h-11 font-semibold text-campus-brand hover:underline";

export function OperationsDesk(props:Props) {
  const admin = useDemoRole()==="admin";
  return <main id="campus-content" tabIndex={-1} className="campus-width pt-2 pb-6 lg:pt-5 lg:pb-16">
    {admin ? <div className="space-y-4"><Desk {...props}/></div> :
      <Link href="/" className={action}>返回首页切换管理员视角 ›</Link>}
  </main>;
}

// Next can replace history.state while navigating. Keep only an opaque key in the URL.
const fleetVisits=new Map<string,{query:string;scope:string;y:number}>();

function Desk({view,suggested,previous}:Props) {
  const [data,setData] = useState<Operations>();
  const [loaded,setLoaded] = useState(-1);
  const [revision,refresh] = useState(0);
  const refreshing=loaded!==revision;
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const params=useSearchParams();
  const saved=view==="fleet"?fleetVisits.get(params.get("visit")??""):undefined;
  const [query,setQuery] = useState(saved?.query??"");
  const [filter,setFilter] = useState(suggested.length?"建议":params.get("mine")==="1"?"我领取的":"未领取");
  const [scope,setScope]=useState(saved?.scope??params.get("filter")??"all");
  const focused=params.get("bike");
  const ready=!!data;
  useEffect(()=>{
    if(view!=="fleet" || focused || !ready) return;
    const entry=saved;
    if(!entry) return;
    const frame=requestAnimationFrame(()=>window.scrollTo(0,entry.y));
    return ()=>cancelAnimationFrame(frame);
  },[view,focused,ready,saved]);
  const recent=new Map<string,number>();
  if(data && view==="fleet") for(const t of data.tickets){
    const age=data.now-Date.parse(t.createdAt);
    if(t.linkedBikeId && age>=0 && age<30*86400000)
      recent.set(t.linkedBikeId,(recent.get(t.linkedBikeId)??0)+1);
  }
  function toggleBike(id?:string){
    const url=new URL(location.href);
    if(!id){
      if(saved) history.back();
      else {
        url.searchParams.delete("bike");
        history.replaceState(null,"",url);
      }
      return;
    }
    const visit=crypto.getRandomValues(new Uint32Array(3)).join("-");
    fleetVisits.set(visit,{query,scope,y:window.scrollY});
    if(fleetVisits.size>20) fleetVisits.delete(fleetVisits.keys().next().value!);
    url.searchParams.set("visit",visit);
    history.replaceState(null,"",url);
    url.searchParams.set("bike",id);
    history.pushState(null,"",url);
    window.scrollTo(0,0);
  }
  const [selected,setSelected] = useState<string[]>(suggested);
  useEffect(()=>{
    const controller = new AbortController();
    campusApi.operations(controller.signal).then((snapshot:Operations)=>{
      if(controller.signal.aborted) return;
      setData(snapshot);
      setError("");
      setSelected(ids=>ids.filter(id=>snapshot.tickets.some(t=>t.id===id && t.status!=="resolved" && (t.history.at(-1)?.action!=="claim" || expiredClaim(t.history.at(-1),snapshot.now)))));
    }).catch(e=>{ if(!controller.signal.aborted) setError(e.message); })
      .finally(()=>{ if(!controller.signal.aborted) setLoaded(revision); });
    return ()=>controller.abort();
  },[revision]);

  async function save(operation:PatrolEvent["action"],ids:string[],batch?:string,note?:string) {
    if(busy || !ids.length) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await campusApi.dispatchPatrol({action:operation,ids,batch,note});
      setSelected([]);
      setQuery("");
      setFilter(operation==="release"?"未领取":operation==="finish"?"已反馈":"我领取的");
      setMessage(operation==="claim"?"已领取 "+ids.length+" 项巡查":operation==="release"?"已退回巡查队列":"现场结果已记录，工单状态未改变");
      setData(undefined);
      refresh(n=>n+1);
    } catch(e) {
      setError(e instanceof Error?e.message:"提交失败，请刷新");
    } finally { setBusy(false); }
  }

  const search = <input type="search" className={field} value={query} onChange={e=>setQuery(e.target.value)}
    aria-label="搜索" placeholder={view==="fleet"?"搜索车型、车主、学号或登记编号":"搜索地点或违停类型"}/>;
  const matches = (text:string)=>text.toLowerCase().includes(query.trim().toLowerCase());
  const fleet = data?.fleet.filter(b=>(scope==="repeat"?(recent.get(b.id)??0)>=2:scope==="pending"?b.pending>0:true) && matches([b.name,b.id,b.student?.name,b.student?.number,b.student?.department,b.student?undefined:b.ownerCode].join(" "))) ?? [];
  const list = data?.tickets.filter(t=>{
    const last=t.history.at(-1);
    if(filter==="建议") return suggested.includes(t.id);
    if(!matches(t.locationLabel+t.violationType)) return false;
    if(filter==="已反馈") return last?.action==="finish";
    if(filter==="全部") return true;
    if(t.status==="resolved") return false;
    return filter==="未领取" ? !last || last.action==="release" || expiredClaim(last,data.now) : t.mine && last?.action==="claim";
  }).sort((a,b)=>filter==="建议"?suggested.indexOf(a.id)-suggested.indexOf(b.id):Date.parse(a.createdAt)-Date.parse(b.createdAt)) ?? [];
  if(view==="fleet" && focused && data){
    const bike=data.fleet.find(b=>b.id===focused);
    return <>
      <button type="button" className={action} onClick={()=>toggleBike()}>‹ 返回车辆档案</button>
      {bike ? <>
        <section className="campus-panel space-y-3 p-4">
          {bike.hasPhoto && <BikePhoto src={bike.photoPath ?? "/api/bikes/"+encodeURIComponent(bike.id)+"?thumbnail=1"} alt={bike.name} width={480} height={300} className="max-h-64 w-full rounded-xl object-contain"/>}
          <h1 className="campus-page-title">{bike.name}</h1>
          <p className="break-all text-xs text-campus-muted">登记编号 {bike.id}</p>
          {bike.student ? <p>{bike.student.name} · {bike.student.department} · {bike.student.number}（示例）</p> : <p>车主编号 {bike.ownerCode}</p>}
          <p className="text-sm text-campus-brand">待挪车 {bike.pending} 条 · 近 30 天关联违停 {recent.get(bike.id)??0} 次</p>
        </section>
        <section className="campus-panel space-y-3 p-4 text-sm"><BikeHistory bike={bike}/></section>
      </> : <p>车辆不存在或已移除</p>}
    </>;
  }
  return <>
    {view==="patrol" && <GovernanceNav current="patrol"/>}
    <header className="flex items-center justify-between gap-2">
      <h1 className="campus-page-title">{titles[view]}</h1>
      {view==="report" && <Link href="/me" className="ml-auto text-sm text-campus-brand print:hidden">返回管理</Link>}
      <button type="button" aria-label="刷新" aria-busy={refreshing} title="刷新"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-campus-line bg-campus-panel text-campus-brand active:bg-campus-soft disabled:opacity-60 print:hidden"
        disabled={busy || refreshing} onClick={()=>refresh(n=>n+1)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={refreshing?"motion-safe:animate-spin":""}>
          <path d="M20 11a8 8 0 1 0-2 6.5M20 5v6h-6"/>
        </svg>
      </button>
    </header>
    {error && <p role="alert" className="text-campus-terra">{error}</p>}
    {message && <p role="status" className="text-campus-brand">{message}</p>}
    {!data && !error && <p role="status">正在加载…</p>}
    {data && view==="report" && <Report key={String(previous)+":"+data.now} data={data} previous={previous}/>}
    {data && view==="fleet" && <>
      <div className="campus-panel grid grid-cols-3 divide-x divide-campus-line py-3">
        {([
          ["all","全部车辆",data.fleet.length],
          ["pending","待挪车",data.fleet.filter(b=>b.pending>0).length],
          ["repeat","30 天重复违停",data.fleet.filter(b=>(recent.get(b.id)??0)>=2).length],
        ] as const).map(([key,label,count])=><button type="button" key={key} aria-pressed={scope===key}
          onClick={()=>{setScope(key);setQuery("");}}
          className="grid gap-1 text-xs text-campus-muted aria-pressed:text-campus-brand">
          <strong className="text-xl tabular-nums">{count}</strong><span>{scope===key?"✓ ":""}{label}</span>
        </button>)}
      </div>
      {search}
      <section className="campus-panel divide-y divide-campus-line px-4 text-sm">
        <div className="flex items-center justify-between py-3">
          <h2 className="font-semibold">登记车辆 <span className="ml-1 text-campus-muted">{fleet.length}</span></h2>
          {fleet.some(b=>b.student) && <span className="text-xs text-campus-muted">示例学生资料均为虚构</span>}
        </div>
        {fleet.map(b=><button key={b.id} type="button" onClick={()=>toggleBike(b.id)} className="flex w-full text-left cursor-pointer list-none items-center gap-2 py-4 sm:gap-4 [&::-webkit-details-marker]:hidden">
            {b.hasPhoto ? <BikePhoto compact src={b.photoPath ?? "/api/bikes/"+encodeURIComponent(b.id)+"?thumbnail=1"} alt={b.name} width={96} height={96} className="size-12 shrink-0 rounded-xl object-cover"/> :
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-campus-soft text-campus-brand sm:size-12">
              <svg aria-hidden="true" viewBox="0 0 32 24" width="29" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="16" r="5"/><circle cx="26" cy="16" r="5"/>
                <path d="M6 16l6-9h10l-6 9H6m10 0L10 4H8m1 0h4m13 12L21 3h4"/>
              </svg>
            </span>}
            <span className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-[1.4fr_1fr_auto] sm:gap-4">
              <strong className="break-words">{b.name}</strong>
              {b.student ? <span className="flex flex-wrap items-center gap-x-2 text-xs text-campus-muted sm:text-sm">
                <span className="font-semibold text-campus-ink">{b.student.name}</span>
                <span>{b.student.department}</span><span className="tabular-nums">{b.student.number}</span>
              </span> : <span className="text-xs text-campus-muted">车主编号 {b.ownerCode}</span>}
              <span className={"text-xs font-medium "+(b.pending?"text-campus-terra":"text-campus-brand")}>
                {b.pending?"待挪车 · "+b.pending+" 条":b.transferred?"有迁移公告":"暂无待办"}
                {(recent.get(b.id)??0)>=2 && " · 30 天违停 "+recent.get(b.id)+" 次"}
              </span>
            </span>
            <svg aria-hidden="true" className="shrink-0 text-campus-muted" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m6 3 5 5-5 5"/></svg>
        </button>)}
        {!fleet.length && <p className="py-6 text-center text-campus-muted">未找到车辆</p>}
      </section>
    </>}
    {data && view==="patrol" && <>
      <div className="flex flex-wrap gap-1">
        {[...(suggested.length?["建议"]:[]),"未领取","我领取的","已反馈","全部"].map(name=>
          <button key={name} aria-pressed={filter===name} onClick={()=>{setFilter(name);setSelected([]);setQuery("");}}
            className={"min-h-11 rounded-lg px-3 text-sm font-semibold "+(filter===name?"bg-campus-soft text-campus-brand":"text-campus-muted")}>{name}</button>)}
      </div>
      {filter!=="建议" && <div onChange={()=>setSelected([])}>{search}</div>}
      <section className="campus-panel divide-y divide-campus-line px-4 text-sm">
        <div className="flex items-center justify-between gap-2 py-3">
          <strong>{filter==="建议"?"小智建议":"巡查工单"} · {list.length}</strong>
          {["未领取","建议","全部"].includes(filter) &&
            <button className="campus-button" disabled={busy||!selected.length} onClick={()=>save("claim",selected)}>领取巡查 ({selected.length})</button>}
        </div>
        {!list.length && <p className="py-6 text-center text-campus-muted">暂无符合条件的工单</p>}
        {list.map(t=>{
          const last=t.history.at(-1);
          const active=t.status!=="resolved";
          const claimed=last?.action==="claim";
          const stale=expiredClaim(last,data.now);
          const canSelect=active&&(!claimed||stale)&&filter!=="已反馈";
          return <article key={t.id} className="space-y-2 py-4">
            <div className="flex items-start justify-between gap-3">
              <label className="flex items-start gap-3 font-bold">
                {canSelect && <input type="checkbox" className="size-5 shrink-0 accent-campus-brand" checked={selected.includes(t.id)}
                  disabled={busy||(!selected.includes(t.id)&&selected.length>=20)}
                  onChange={e=>setSelected(e.target.checked?[...selected,t.id]:selected.filter(id=>id!==t.id))}/>}
                {t.locationLabel}
              </label>
              <span className="shrink-0 text-campus-brand">{!active?"已结案":stale?"可接班":claimed?(t.mine?"本人巡查中":"他人巡查中"):last?.action==="finish"?"已反馈":"未领取"}</span>
            </div>
            <p className="text-campus-muted">{t.violationType} · {time(t.createdAt)}
              {active && data.now-Date.parse(t.createdAt)>=86400000 && <strong className="text-campus-terra"> · 超时</strong>}</p>
            {active && claimed && <p className="text-sm">负责人 · {last.staff} · 已领 {Math.max(0,Math.floor((data.now-Date.parse(last.at))/60000))} 分钟</p>}
            {!!t.history.length && <details open={filter==="已反馈"}>
              <summary className="cursor-pointer text-xs text-campus-brand">处理记录（{t.history.length}）</summary>
              {t.history.map((h,i)=><p key={i} className="break-words py-1 text-xs text-campus-muted">{time(h.at)} · {h.staff} · {verbs[h.action]} {h.note}</p>)}
            </details>}
            {active && claimed && t.mine && <form onSubmit={e=>{
              e.preventDefault();
              void save("finish",[t.id],last.batch,String(new FormData(e.currentTarget).get("note")));
            }}>
              <input className={field} name="note" aria-label="现场结果" required maxLength={240} placeholder="填写现场核查结果"/>
              <div className="mt-2 flex justify-between">
                <button type="button" className={action} disabled={busy} onClick={()=>save("release",[t.id],last.batch)}>退回队列</button>
                <button className="campus-button" disabled={busy}>提交反馈</button>
              </div>
            </form>}
            <Link className={action+" inline-flex items-center"} href={"/bikes#"+t.id}>{active?"处理工单":"查看工单"} ›</Link>
          </article>;
        })}
      </section>
    </>}
  </>;
}

function Report({data,previous}:{data:Operations;previous:boolean}) {
  const [preview,setPreview]=useState<ReturnType<typeof exportMonthlyPdf>>();
  const [exportHint,setExportHint]=useState("");
  const report=governanceReport(data.tickets,data.now,previous);
  const prior=governanceReport(data.tickets,data.now,true);
  const volume=report.total;
  const priorVolume=prior.total;
  const moves=data.moves.filter(m=>report.inPeriod(m.at));
  const patrols=data.tickets.flatMap(t=>t.history).filter(h=>h.action==="finish" && report.inPeriod(h.at));
  return <>
    <div className="flex items-center justify-between print:hidden">
      <Link className={action+" flex items-center"} href={"/manage?view=report&period="+(previous?"current":"previous")}>{previous?"查看本月":"查看上月"} ›</Link>
      <button className="campus-button" type="button" onClick={()=>{
        try {
          const result=exportMonthlyPdf({
            month:report.title, total:volume, closed:report.closed, repeated:report.repeated.length,
            prior:previous?undefined:priorVolume, cutoff:time(new Date(data.now).toISOString()),
            feedback:patrols.length, batches:moves.length, moved:moves.reduce((n,m)=>n+m.count,0),
            rows:report.places.slice(0,10).map(g=>({name:report.label(g[0]),count:g.length})),
          }, /MicroMessenger/i.test(navigator.userAgent));
          setPreview(result);
          setExportHint(result?"":"若未下载，请用系统浏览器打开月报后导出。");
        } catch {
          setExportHint("导出失败，请换用系统浏览器重试。");
        }
      }}>导出 PDF</button>
    </div>
    {preview && <section className="space-y-3 print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        {navigator.canShare?.({files:[preview.file]}) && <button className={action} onClick={async()=>{
          try { await navigator.share({files:[preview.file]}); }
          catch(e){ if(!(e instanceof Error && e.name==="AbortError")) setExportHint("分享失败，请复制月报链接。"); }
        }}>分享 PDF</button>}
        <button type="button" className={action} onClick={async()=>{
          const link=location.origin+"/manage?view=report&period="+(previous?"previous":"current");
          try {
            await navigator.clipboard.writeText(link);
            setExportHint("已复制月报链接，请粘贴到浏览器地址栏。");
          } catch { setExportHint(link); }
        }}>复制月报链接</button>
        <button type="button" className={action+" ml-auto"} onClick={()=>{setPreview(undefined);setExportHint("");}}>收起</button>
      </div>
      <p className="text-sm text-campus-muted">长按图片保存。下载 PDF 可复制链接到浏览器，切换管理员视角后导出。</p>
      {exportHint && <p role="status" className="break-all select-text text-sm">{exportHint}</p>}
      <Image unoptimized src={preview.image} width={1785} height={2526} alt="治理月报图片" className="w-full rounded-lg"/>
    </section>}
    {!preview && exportHint && <p role="status" className="text-sm text-campus-muted print:hidden">{exportHint}</p>}
    <section className="governance-report campus-panel space-y-4 p-5 text-sm leading-7">
      <h2 className="font-bold">PTU 校园自行车管理平台</h2>
      <p>{report.summary}</p>
      {!previous && <div className="grid grid-cols-2 gap-4 border-y border-campus-line py-3">
        {[[ "上月全月",priorVolume ],[ "本月至今",volume ]].map(([name,count])=>
          <div key={name}><p className="text-xs text-campus-muted">{name}</p>
            <strong className="text-xl tabular-nums">{count} 单</strong>
          </div>)}
      </div>}
      <p>现场反馈 {patrols.length} 次，集中迁移 {moves.length} 批，共 {moves.reduce((n,m)=>n+m.count,0)} 辆次。</p>
      <h3 className="border-t border-campus-line pt-4 font-bold">违停点位排行</h3>
      {report.places.slice(0,10).map(g=><div key={g[0].id}>
        <div className="flex justify-between gap-2"><span>{report.label(g[0])}</span><strong className="shrink-0">{g.length} 单</strong></div>
        <div className="h-1 rounded-full bg-campus-soft"><div className="h-full rounded-full bg-campus-brand" style={{width:100*g.length/report.places[0].length+"%"}}/></div>
      </div>)}
      <p>{report.places.length?"建议优先复查"+report.label(report.places[0][0])+"的停车秩序。":"当月暂无违停工单。"}</p>
      <p className="text-xs text-campus-muted">截至 {time(new Date(data.now).toISOString())} · 结案率按当月新增工单的当前状态计算</p>
    </section>
  </>;
}
