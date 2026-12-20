"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { campusApi, getErrorMessage, itemHref } from "@/lib/api-client";
import { eligible, fingerprint, matchEvent, rememberWatch } from "@/lib/posted-matches";
import type { DiscoveryMatch, PublicItem } from "@/types/api";
import { MatchCards, MatchScan, scanDuration } from "./match-results";

export function PublishedMatches({ id }: { id: string }) {
  const [item, setItem] = useState<PublicItem>();
  const [matches, setMatches] = useState<DiscoveryMatch[]>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    async function load() {
      const {item:source} = await campusApi.item(id,controller.signal);
      if (controller.signal.aborted) return;
      setItem(source);
      const [{ items }, { matches: results }] = await Promise.all([
        campusApi.items({ type: source.type === "lost" ? "found" : "lost" }, controller.signal),
        campusApi.match(source.id, controller.signal),
      ]);
      const pool = eligible(items,source.type);
      return {source,pool,results};
    }
    Promise.all([load(),scanDuration()]).then(([data])=>{
      if(controller.signal.aborted || !data) return;
      setMatches(data.results);
      rememberWatch(id, data.source.status !== "resolved" ? {
        id, type: data.source.type, seen: fingerprint(data.pool), matched: data.results.map(match => match.item.id),
      } : undefined);
    }).catch(err=>{if(!controller.signal.aborted)setError(getErrorMessage(err));});
    function update(event: Event) {
      const data = (event as CustomEvent<{id:string;matches:DiscoveryMatch[]}>).detail;
      if (data.id === id) setMatches(data.matches);
    }
    window.addEventListener(matchEvent,update);
    return ()=>{controller.abort();window.removeEventListener(matchEvent,update);};
  },[id,attempt]);

  return <main id="campus-content" tabIndex={-1} className="campus-width py-6 sm:py-9">
    <div className="ai-finder space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-campus-soft px-2.5 py-0.5 text-xs font-semibold text-campus-deep">
          ✓ 发布成功
        </span>
        <span className="ai-chip">✦ AI 立即匹配</span>
        {item && <span className="text-sm font-semibold text-campus-ink">{item.title}</span>}
      </div>
      <h1 className="app-page-title">
        {matches
          ? matches.length
            ? `发布成功 · 为你匹配到 ${matches.length} 件相近物品`
            : "发布成功 · 已加入 AI 持续匹配"
          : "发布成功 · 正在立即为你匹配"}
      </h1>
      {!matches && !error && <MatchScan lookingForLost={item?.type === "found"}/>}
      {error && <div role="alert">{error} <button className="ai-example" onClick={()=>{setError("");retry(n=>n+1);}}>重试匹配</button></div>}
      {matches && (matches.length ? <MatchCards matches={matches}/> : <p role="status" className="text-sm text-campus-muted">
        {item?.type === "found" ? "当前暂无相近寻物启事，后续有新发布时会自动比对提醒。" : "当前暂无相近招领记录，后续有新招领发布时会自动比对提醒。"}
      </p>)}
      <div className="flex flex-wrap gap-3 pt-1">
        <Link href={itemHref(id)} className="campus-button">查看已发布物品</Link>
        <Link href="/" className="campus-button campus-button--secondary">返回物品广场</Link>
      </div>
    </div>
  </main>;
}
