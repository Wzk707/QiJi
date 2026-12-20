"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { campusApi } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import type { DiscoveryMatch } from "@/types/api";
import { MatchCards, MatchScan, scanDuration } from "./match-results";

const examples = ["昨天在图书馆丢了黑色折叠伞", "食堂的白色蓝牙耳机", "蓝色校园卡套，带挂绳"];

export function MatchSearch() {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<DiscoveryMatch[]>();
  const [local, setLocal] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(""); setResults(undefined);
    if (!text.trim() && !file) { setError("请描述物品，或选择一张照片。"); input.current?.focus(); return; }
    setBusy(true);
    try {
      const match = async () => {
        const image = file ? await preparePhoto(file) : undefined;
        return campusApi.searchMatches({ description: text.trim(), imageBase64: image });
      };
      const [result] = await Promise.all([match(), scanDuration()]);
      setResults(result.matches); setLocal(result.usedMock);
    } catch (e) { setError(e instanceof Error ? e.message : "匹配失败，请重试。"); }
    finally { setBusy(false); }
  }

  return <section className="ai-finder" aria-labelledby="finder-title">
    <div className="flex flex-wrap items-center gap-2.5">
      <h2 id="finder-title" className="text-xl font-bold sm:text-2xl">AI 智能匹配</h2>
      <span className="ai-chip">✦ 跨模态匹配</span>
    </div>
    <form onSubmit={search} className="mt-3.5"><fieldset disabled={busy} className="min-w-0 space-y-3">
      <div className="finder-input"><input ref={input} aria-label="描述你丢的东西" maxLength={1000} value={text} onChange={e=>setText(e.target.value)}
        placeholder="描述你丢的东西，比如：黑色双肩包，拉链有小挂件" /><button className="campus-button ai-button" type="submit">AI 匹配</button></div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-campus-muted">试试：</span>
        {examples.map(example => <button key={example} className="ai-example" type="button" onClick={()=>{setText(example);input.current?.focus();}}>{example}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="photo-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-4.5-4.5L9 18" />
          </svg>
          <input ref={photo} type="file" className="sr-only" accept={supportedPhotos.join(",")} onChange={e=>setFile(e.target.files?.[0])}/>
          上传照片以图搜图
        </label>
        {file && <><span className="min-w-0 max-w-full truncate rounded-full bg-white px-2.5 py-1 text-xs font-medium text-campus-ink border border-[#ddd2f3]">{file.name}</span><button type="button" className="text-xs font-semibold text-campus-ai underline" onClick={()=>{setFile(undefined);if(photo.current) photo.current.value="";}}>移除</button></>}
      </div>
    </fieldset></form>
    {busy && <MatchScan />}
    {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
    {results && <div className="mt-5 space-y-3">
      <p role="status" className="text-sm text-campus-muted">{results.length ? "找到 " + results.length + " 件可能匹配的招领物品" : "暂无匹配，试试补充物品名称、颜色或地点。"} · {local ? "标签匹配" : "跨模态向量匹配"}</p>
      <MatchCards matches={results}/>
      <div className="flex flex-wrap gap-2.5">
        <Link className="campus-button ai-button"
          href={{ pathname: "/agent", query: text.trim() ? { q: text.trim(), intent: "lost" } : { intent: "lost" } }}>
          ✦ 去小智持续监控 →
        </Link>
        <Link className="campus-button campus-button--secondary"
          href={{ pathname: "/publish", query: { task: "lost", description: text.trim() } }}>
          发布寻物启事
        </Link>
      </div>
    </div>}
  </section>;
}
