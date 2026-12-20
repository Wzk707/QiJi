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

  return <main id="campus-content" tabIndex={-1} className="campus-width py-6 sm:py-10">
    <div className="ai-finder space-y-4">
      <p className="text-sm font-semibold text-campus-brand">{item ? "已发布 · " + item.title : "发布后匹配"}</p>
      <h1 className="app-page-title">{matches ? "AI 已为你找到 " + matches.length + " 件可能匹配" : "AI 正在查找匹配"}</h1>
      {!matches && !error && <MatchScan lookingForLost={item?.type === "found"}/>}
      {error && <div role="alert">{error} <button className="ai-example" onClick={()=>{setError("");retry(n=>n+1);}}>重试匹配</button></div>}
      {matches && (matches.length ? <MatchCards matches={matches}/> : <div role="status">
        <p>{item?.type === "found" ? "暂无匹配，有新寻物启事发布时将自动为你推送" : "暂无匹配，有新招领发布时将自动为你推送"}</p>
        <p className="mt-1 text-sm text-campus-muted">在此浏览器使用智寻校园时，会收到站内提醒。</p></div>)}
      <div className="flex flex-wrap gap-3"><Link href={itemHref(id)} className="campus-button campus-button--secondary">查看已发布物品</Link><Link href="/" className="campus-button campus-button--secondary">返回广场</Link></div>
    </div>
  </main>;
}
