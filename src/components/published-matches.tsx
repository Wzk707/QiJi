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

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const { item: source } = await campusApi.item(id, controller.signal);
      if (controller.signal.aborted) return;
      setItem(source);
      const [{ items }, { matches: results }] = await Promise.all([
        campusApi.items({ type: source.type === "lost" ? "found" : "lost" }, controller.signal),
        campusApi.match(source.id, controller.signal),
      ]);
      const pool = eligible(items, source.type);
      return { source, pool, results };
    }
    Promise.all([load(), scanDuration()]).then(([data]) => {
      if (controller.signal.aborted || !data) return;
      setMatches(data.results);
      rememberWatch(id, data.source.status !== "resolved" ? {
        id, type: data.source.type, seen: fingerprint(data.pool), matched: data.results.map(match => match.item.id),
      } : undefined);
    }).catch(err => { if (!controller.signal.aborted) setError(getErrorMessage(err)); });

    function update(event: Event) {
      const data = (event as CustomEvent<{ id: string; matches: DiscoveryMatch[] }>).detail;
      if (data.id === id) setMatches(data.matches);
    }
    window.addEventListener(matchEvent, update);
    return () => { controller.abort(); window.removeEventListener(matchEvent, update); };
  }, [id, attempt]);

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-5 sm:py-8">
      <div className="campus-panel space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="status-tag" data-status="open">已发布</span>
          {item && <span className="text-sm font-semibold text-campus-ink">{item.title}</span>}
        </div>
        <h1 className="app-page-title">
          {matches
            ? matches.length
              ? `找到 ${matches.length} 条相近记录`
              : "已发布，后续有相近记录会自动提醒"
            : "发布成功，正在查找相近记录"}
        </h1>
        {!matches && !error && <MatchScan lookingForLost={item?.type === "found"} />}
        {error && (
          <div role="alert" className="text-sm text-red-800">
            {error}{" "}
            <button type="button" className="font-semibold text-campus-brand hover:underline" onClick={() => { setError(""); retry(n => n + 1); }}>
              重试
            </button>
          </div>
        )}
        {matches && (
          matches.length
            ? <MatchCards matches={matches} />
            : (
              <p role="status" className="text-sm text-campus-muted">
                {item?.type === "found"
                  ? "暂时没有相近的寻车启事，后续有新发布时会在「我的」提醒。"
                  : "暂时没有相近的无主车辆上报，后续有新发布时会在「我的」提醒。"}
              </p>
            )
        )}
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Link href={itemHref(id)} className="campus-button">查看已发布车辆</Link>
          <Link href="/me" className="campus-button campus-button--secondary">查看我的记录</Link>
          <Link href="/" className="campus-button campus-button--secondary">返回广场</Link>
        </div>
      </div>
    </main>
  );
}
