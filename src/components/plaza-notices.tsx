"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { campusApi, itemHref } from "@/lib/api-client";
import type { ClaimNotice } from "@/types/claim";
import { useDemoRole } from "./demo-shell";
import { formatCampusDate } from "./item-card";

const DISMISSED_KEY = "campus:notices-dismissed";
const PREVIEW_COUNT = 3;

function readDismissed(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function storeDismissed(ids: string[]) {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // Storage may be unavailable in private mode; the current visit still hides them.
  }
}

export function PlazaNotices() {
  const role = useDemoRole();
  const [notices, setNotices] = useState<ClaimNotice[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await campusApi.me(role, controller.signal);
        if (controller.signal.aborted) return;
        setNotices(data.notifications);
        setDismissed(readDismissed());
      } catch {
        // Silent: plaza browsing should not be blocked when notifications fail to load.
      }
    }
    void load();
    const onUpdate = () => { void load(); };
    window.addEventListener("focus", onUpdate);
    window.addEventListener("campus:me-updated", onUpdate);
    return () => {
      controller.abort();
      window.removeEventListener("focus", onUpdate);
      window.removeEventListener("campus:me-updated", onUpdate);
    };
  }, [role]);

  function dismiss(ids: string[]) {
    const next = [...new Set([...readDismissed(), ...dismissed, ...ids])].slice(-200);
    storeDismissed(next);
    setDismissed(next);
  }

  const visible = notices.filter((notice) => !dismissed.includes(notice.id));
  if (!visible.length) return null;
  const shown = visible.slice(0, PREVIEW_COUNT);

  return (
    <aside className="plaza-notice-pop" role="region" aria-label="个人通知" aria-live="polite">
      <div className="flex items-center justify-between gap-2 border-b border-campus-line bg-campus-ai-soft/60 px-4 py-2.5">
        <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-campus-ink">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-campus-ai text-white" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" />
            </svg>
          </span>
          个人通知
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-campus-ai">{visible.length}</span>
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/me" onClick={() => dismiss(visible.map((notice) => notice.id))}
            className="text-xs font-semibold text-campus-ai hover:underline">
            查看全部
          </Link>
          <button type="button" aria-label="关闭个人通知" title="关闭个人通知"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-campus-muted hover:bg-white hover:text-campus-ink"
            onClick={() => dismiss(visible.map((notice) => notice.id))}>
            ×
          </button>
        </div>
      </div>
      <ul className="divide-y divide-campus-line">
        {shown.map((notice) => (
          <li key={notice.id}>
            <Link href={itemHref(notice.itemId)} onClick={() => dismiss([notice.id])}
              className="block px-4 py-2.5 transition-colors hover:bg-campus-bg">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-sm font-semibold text-campus-ink">「{notice.title}」</p>
                <time dateTime={notice.createdAt} className="shrink-0 text-[11px] text-campus-muted tabular-nums">
                  {formatCampusDate(notice.createdAt)}
                </time>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-campus-muted">{notice.text}</p>
            </Link>
          </li>
        ))}
      </ul>
      {visible.length > shown.length && (
        <div className="border-t border-campus-line bg-campus-bg/70 px-4 py-2 text-xs text-campus-muted">
          还有 {visible.length - shown.length} 条通知，前往
          <Link href="/me" onClick={() => dismiss(visible.map((notice) => notice.id))}
            className="font-semibold text-campus-ai hover:underline">
            「我的」查看全部 →
          </Link>
        </div>
      )}
    </aside>
  );
}
