"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { campusApi, itemHref } from "@/lib/api-client";
import { eligible, fingerprint, matchEvent, readWatches, rememberWatch } from "@/lib/posted-matches";

export function MatchAlert() {
  const [notice, setNotice] = useState<{ id: string; title: string }>();
  const pathname = usePathname();
  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    async function check() {
      const watches = readWatches();
      if (checking || document.hidden || !watches.length) return;
      checking = true;
      try {
        const { items } = await campusApi.items({}, controller.signal);
        for (const watch of watches) {
          if (controller.signal.aborted) return;
          const item = items.find(i => i.id === watch.id);
          if (!item || item.status === "resolved") { rememberWatch(watch.id); continue; }
          const pool = eligible(items, item.type);
          const seen = fingerprint(pool);
          if (seen === watch.seen) continue;
          const { matches } = await campusApi.match(item.id, controller.signal);
          if (controller.signal.aborted) return;
          const previous = Array.isArray(watch.matched) ? watch.matched : [];
          const newMatches = matches.filter(match => match.score >= 60 && !previous.includes(match.item.id));
          const matched = [...new Set([...previous, ...matches.map(match => match.item.id)])];
          rememberWatch(item.id, { ...watch, seen, matched });
          if (!newMatches.length) continue;
          setNotice({ id: item.id, title: item.title });
          window.dispatchEvent(new CustomEvent(matchEvent, { detail: { id: item.id, matches } }));
        }
      } catch { /* A later check retries after a connection error. */ }
      finally { checking = false; }
    }
    void check();
    const timer = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", check); };
  }, []);
  if (!notice || pathname === itemHref(notice.id) + "/matches") return null;
  return (
    <aside className="campus-width match-alert" aria-live="polite">
      <Link href={itemHref(notice.id) + "/matches"} onClick={() => setNotice(undefined)}>
        「{notice.title}」有新的相近记录，查看详情 ›
      </Link>
      <button type="button" onClick={() => setNotice(undefined)} aria-label="关闭提醒">关闭</button>
    </aside>
  );
}
