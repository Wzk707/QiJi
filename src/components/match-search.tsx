"use client";

import { useRef, useState, type FormEvent } from "react";
import { campusApi } from "@/lib/api-client";
import { preparePhoto, supportedPhotos } from "@/lib/item-photo";
import { rankCandidates, searchClues, type DiscoveryMatch } from "@/lib/discovery-match";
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
        const [analysis, list] = await Promise.all([campusApi.analyzeImage({description: text.trim(), imageBase64: image}), campusApi.items({type:"found"})]);
        const clues = searchClues(text.trim(), analysis, image);
        return { matches: await rankCandidates(clues, list.items.filter(item => item.status !== "resolved")), usedMock: analysis.usedMock };
      };
      const [result] = await Promise.all([match(), scanDuration()]);
      setResults(result.matches); setLocal(result.usedMock);
    } catch (e) { setError(e instanceof Error ? e.message : "匹配失败，请重试。"); }
    finally { setBusy(false); }
  }

  return <section className="ai-finder" aria-labelledby="finder-title">
    <h2 id="finder-title" className="text-2xl font-bold sm:text-3xl">AI 智能匹配</h2>
    <p className="mt-1 text-campus-muted">不用刷帖，描述一下，AI 帮你找</p>
    <form onSubmit={search} className="mt-4"><fieldset disabled={busy} className="min-w-0 space-y-3">
      <div className="finder-input"><input ref={input} aria-label="描述你丢的东西" maxLength={1000} value={text} onChange={e=>setText(e.target.value)}
        placeholder="描述你丢的东西，比如：黑色双肩包，拉链有小挂件" /><button className="campus-button ai-button" type="submit">AI 匹配</button></div>
      <div className="flex flex-wrap items-center gap-2">{examples.map(example => <button key={example} className="ai-example" type="button" onClick={()=>{setText(example);input.current?.focus();}}>{example}</button>)}</div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="photo-search"><input ref={photo} type="file" className="sr-only" accept={supportedPhotos.join(",")} onChange={e=>setFile(e.target.files?.[0])}/>上传照片以图搜图</label>
        {file && <><span className="min-w-0 max-w-full truncate">{file.name}</span><button type="button" className="underline" onClick={()=>{setFile(undefined);if(photo.current) photo.current.value="";}}>移除</button></>}
      </div>
    </fieldset></form>
    {busy && <MatchScan />}
    {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
    {results && <div className="mt-5 space-y-3"><p role="status" className="text-sm text-campus-muted">{results.length ? "找到 " + results.length + " 件可能匹配的招领物品" : "暂无匹配，试试补充物品名称、颜色或地点。"} · {local ? "本地特征比对" : "AI 特征识别"}</p><MatchCards matches={results}/></div>}
  </section>;
}
