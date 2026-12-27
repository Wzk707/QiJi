"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { type ServiceReply, type ServiceRow } from "@/types/service";
import type { DemoRole } from "@/types/api";
import { useDemoRole } from "./demo-shell";
import { SearchPhoto } from "./search-photo";
import { ConfirmDialog } from "./confirm-dialog";

export function ServiceAssistant({ start }: { start?: string }) {
  const role = useDemoRole();
  return <Conversation key={role + ":" + start} role={role} start={start} />;
}

type Turn = ServiceReply & { question?: string; id?: number };

function Conversation({role, start}: {role: DemoRole; start?: string}) {
  const admin = role === "admin";
  const first = admin ? (start==="overdue"?"逾期工单":"治理报告") : start === "lost" ? "查找车辆" : start === "progress" ? "上报进度" : "挪车提醒";
  const [turns,setTurns] = useState<Turn[]>([]);
  const [busy,setBusy] = useState(true);
  const groups = admin ? [
    ["工单跟进","逾期工单","公示到期"],
    ["巡查建议","重复违停"],
    ["迁移管理"],
    ["治理报告","本周报告","治理月报"],
  ] : [
    ["查找车辆"],
    ["我的车辆","挪车提醒"],
    ["违停上报","上报进度"],
    ["停车推荐"],
  ];
  const current = turns.length ? turns.at(-1)?.question ?? first : "";
  const related = groups.find(group=>group.includes(current));
  const [input,setInput] = useState("");
  const [done,setDone] = useState<string[]>([]);
  const [feedback,setFeedback] = useState("");
  const [pendingMove,setPendingMove] = useState<{question:string;move:NonNullable<ServiceRow["move"]>}>();
  const sequence=useRef(0);
  const latest = useRef<HTMLLIElement>(null);

  useEffect(()=>{
    let active = true;
    campusApi.service(first,role).then(reply=>{
      if(active) setTurns([reply]);
    }).catch(error=>{
      if(active) setTurns([{text:getErrorMessage(error),rows:[]}]);
    }).finally(()=>{if(active) setBusy(false);});
    return ()=>{active=false;};
  },[first,role]);

  useEffect(()=>{
    if(turns.at(-1)?.question) latest.current?.scrollIntoView({block:"nearest"});
  },[turns]);

  async function ask(question:string, move?:ServiceRow["move"]) {
    if(busy || !question.trim() || (move && admin)) return;
    const id=++sequence.current;
    setBusy(true);
    setFeedback("");
    try {
      if(move){
        await campusApi.handleBikeMessage(move.bikeId,move.messageId,role);
        setDone(ids=>[...ids,move.messageId]);
        setTurns(list=>[...list,{id,question,text:"已确认挪车。",rows:[]}]);
      } else {
        const reply = await campusApi.service(question,role,turns.at(-1)?.filters);
        setTurns(list=>[...list.slice(-19),{id,question,...reply}]);
      }
    } catch(error) {
      setTurns(list=>[...list,{id,question,text:getErrorMessage(error),rows:[]}]);
    } finally {setBusy(false);}
  }

  // Keep the action only on the newest occurrence of each reminder.
  const lastMove = new Map<string,number>();
  turns.forEach((turn,i)=>turn.rows.forEach(row=>{
    if(row.move) lastMove.set(row.move.messageId,i);
  }));

  async function copy(turn:Turn) {
    try {
      await navigator.clipboard.writeText([turn.text,...turn.rows.filter(r=>r.detail).map(r=>r.title+" "+r.detail)].join("\n"));
      setFeedback("报告已复制");
    } catch {setFeedback("请选中报告手动复制");}
  }

  return <main id="campus-content" tabIndex={-1} className="campus-width">
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] max-w-3xl flex-col gap-4 py-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="campus-page-title">小智</h1>
        <button disabled={busy} onClick={()=>{setTurns([]); setInput(""); setFeedback("");}} className="px-2 py-3 text-sm text-campus-brand">清空</button>
      </header>
      <div role="group" aria-label="常用服务" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {groups.map(([tool])=><button key={tool} disabled={busy} onClick={()=>void ask(tool)}
          className="min-h-11 rounded-xl border border-campus-line bg-campus-panel text-sm font-medium text-campus-ink transition-colors hover:border-campus-brand hover:bg-campus-soft hover:text-campus-brand disabled:opacity-60">{tool}</button>)}
      </div>
      <ol role="log" aria-label="小智服务" className="grow space-y-5 text-sm leading-6 [overflow-wrap:anywhere]">
        {turns.map((turn,i)=><li key={turn.id??0} ref={i===turns.length-1?latest:null} className="scroll-mb-40">
          {turn.question && <p className="mb-3 ml-auto w-fit max-w-[86%] rounded-2xl rounded-tr-sm bg-campus-brand px-4 py-2.5 text-campus-on-accent shadow-xs">{turn.question}</p>}
          <section className="campus-panel max-w-xl divide-y divide-campus-line px-4">
            <p className="py-3 font-semibold">{turn.text}</p>
            {i===turns.length-1 && related && related.length>1 && (
              <div className="flex flex-wrap gap-x-5">
                {related.slice(1).filter(label=>label!==current).map(label=>
                  <button key={label} disabled={busy} className="min-h-11 font-medium text-campus-brand" onClick={()=>void ask(label)}>{label} ›</button>)}
              </div>
            )}
            {turn.rows.map((row,n)=>{
              if(!admin && row.href==="/moves?photo=1") return <SearchPhoto key={n} inline/>;
              const content = <span className="min-w-0"><strong className="block">{row.title}</strong>
                {row.detail && <span className="text-campus-muted">{row.detail}</span>}</span>;
              const line = "flex min-h-12 items-center justify-between gap-3 py-2";
              return row.href ? <Link key={n} href={row.href} className={line}>{content}<span className="text-xl text-campus-brand">›</span></Link> :
                <div key={n} className={line}>{content}
                  {!admin && row.move && lastMove.get(row.move.messageId)===i && <button className="shrink-0 py-3 font-semibold text-campus-brand" disabled={busy||done.includes(row.move.messageId)}
                    onClick={()=>{if(!busy)setPendingMove({question:"我已挪走 · "+row.title,move:row.move!});}}>{done.includes(row.move.messageId)?"已响应":"我已挪走"}</button>}
                </div>;
            })}
            {turn.report && <button className="w-full py-3 text-left font-semibold text-campus-brand" onClick={()=>void copy(turn)}>复制报告</button>}
          </section>
        </li>)}
      </ol>
      <div className="sticky bottom-[calc(5.6rem+env(safe-area-inset-bottom))] bg-campus-bg py-2 md:bottom-0">
        <p role="status" className="text-sm text-campus-muted">{busy?"正在查询…":feedback}</p>
        <form className="flex gap-2" onSubmit={event=>{event.preventDefault();if(!busy && input.trim()){void ask(input.trim());setInput("");}}}>
          <input className="campus-control min-w-0 flex-1 bg-campus-panel-soft" aria-label="咨询小智" placeholder={admin?"本周哪里违停最多？":"我的车停在图书馆，今天不见了"} value={input} maxLength={300} onChange={e=>setInput(e.target.value)}/>
          <button className="campus-button shrink-0" disabled={busy||!input.trim()}>发送</button>
        </form>
      </div>
    </div>
    <ConfirmDialog
      open={Boolean(pendingMove)}
      title="确认已挪车"
      description="确认已将这辆自行车挪至合规区域？关联的违停工单将一并结案。"
      confirmLabel="我已挪走"
      onCancel={()=>setPendingMove(undefined)}
      onConfirm={()=>{
        const pending=pendingMove;
        setPendingMove(undefined);
        if(pending) void ask(pending.question,pending.move);
      }}
    />
  </main>;
}
