"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { campusApi, getErrorMessage } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { campusDate, source } from "@/types/relocation";

export function SearchPhoto({inline=false}:{inline?:boolean}) {
  const picker=useRef<HTMLInputElement>(null);
  const [result,setResult] = useState<Awaited<ReturnType<typeof campusApi.searchRelocation>>>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function search(file:File) {
    setBusy(true); setResult(undefined); setMessage("正在对比近 90 天现场照片…");
    try {
      const data = await campusApi.searchRelocation(await preparePhoto(file));
      setResult(data);
      setMessage(!data.total?"近 90 天暂无迁移现场照片。":data.online?"已检索 "+data.indexed+" / "+data.total+" 批。请核对车辆细节。":
        "当前仅支持相同照片，可按地点和日期查询。");
    } catch(e){setMessage(getErrorMessage(e));}finally{setBusy(false);}
  }
  return <section className={inline?"space-y-2 pb-2":"campus-panel space-y-4 p-4"}>
    <button type="button" disabled={busy} onClick={()=>picker.current?.click()}
      className={inline?"flex min-h-12 w-full items-center justify-between text-left font-semibold text-campus-brand":"campus-button"}>
      {busy?"正在查找…":result?"重新选择照片":inline?"选择照片":"上传自行车照片"}
      {inline && <span aria-hidden="true">＋</span>}
    </button>
    <input ref={picker} type="file" disabled={busy} hidden accept={supportedPhotos.join(",")} onChange={e=>{
      const file=e.target.files?.[0];e.target.value="";if(file)void search(file);
    }}/>
    {message && <p role="status" className="text-sm text-campus-muted">{message}</p>}
    {result?.results.map(r=><Link className="block border-t border-campus-line py-3 font-semibold [overflow-wrap:anywhere]" key={r.id} href={"/moves/"+r.id+"#scene-"+r.index}>
      {r.ended?"已结束 · ":r.updatedAt?"已更正 · ":""}{source(r)}{!r.ended&&" → "+r.destination}<span className="block text-sm text-campus-brand">{campusDate(r.movedAt).slice(0,10)} · 查看相似现场 ›</span>
    </Link>)}
    {result&&!result.results.length&&<Link className="block text-campus-brand" href="/moves">未找到相似照片，按地点查询 ›</Link>}
  </section>;
}
