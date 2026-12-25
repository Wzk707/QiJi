"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type DiscoveryMatch } from "@/types/api";
import { formatCampusDate, ItemStatusBadge } from "./item-card";
import { ItemThumb } from "./item-thumb";

const phases = ["正在查找相关记录…", "正在比对地点与特征…", "即将呈现结果…"];

export function MatchScan({ lookingForLost = false }: { lookingForLost?: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const second = setTimeout(() => setStep(1), 250);
    const third = setTimeout(() => setStep(2), 500);
    return () => { clearTimeout(second); clearTimeout(third); };
  }, []);
  return (
    <div className="match-scan" role="status">
      <span aria-hidden="true" />
      {lookingForLost && step === 1 ? "正在比对寻物启事…" : phases[step]}
    </div>
  );
}

export function scanDuration() {
  return new Promise<void>(resolve => setTimeout(resolve, 650));
}

export function MatchCards({ matches }: { matches: DiscoveryMatch[] }) {
  if (!matches.length) return null;
  return (
    <ul aria-label="相近物品" className="item-row-list">
      {matches.map(({ item, reason }) => (
        <li key={item.id}>
          <article className="item-row">
            <ItemThumb src={item.imageUrl} alt={item.title} category={item.category} size="match" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 truncate text-[15px] font-semibold text-campus-ink">
                  <Link href={itemHref(item.id)} className="item-card-link hover:text-campus-brand">
                    {item.title}
                  </Link>
                </h3>
                <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-campus-brand">
                  <ItemStatusBadge status={item.status} type={item.type} />
                  <span aria-hidden="true" className="text-slate-400">›</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-campus-muted">
                <span className="min-w-0 truncate">{formatItemLocation(item)}</span>
                <time dateTime={item.occurredAt} className="shrink-0 whitespace-nowrap text-[11px] tabular-nums">
                  {formatCampusDate(item.occurredAt)}
                </time>
              </div>
              {reason && (
                <p className="line-clamp-1 text-xs text-slate-500">{reason}</p>
              )}
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
