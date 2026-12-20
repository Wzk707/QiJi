"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type DiscoveryMatch } from "@/types/api";
import { formatCampusDate } from "./item-card";

const phases = ["正在理解你的描述…", "正在比对招领物品库…", "正在计算匹配度…"];

export function MatchScan({ lookingForLost = false }: { lookingForLost?: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const second = setTimeout(() => setStep(1), 500);
    const third = setTimeout(() => setStep(2), 1000);
    return () => { clearTimeout(second); clearTimeout(third); };
  }, []);
  return (
    <div className="match-scan" role="status">
      <span aria-hidden="true" />
      {lookingForLost && step === 1 ? "正在比对寻物启事库…" : phases[step]}
    </div>
  );
}

export function scanDuration() {
  return new Promise<void>(resolve => setTimeout(resolve, 1500));
}

export function MatchCards({ matches }: { matches: DiscoveryMatch[] }) {
  if (!matches.length) return null;
  return (
    <div className="space-y-3">
      <details className="text-xs text-campus-muted sm:text-sm">
        <summary className="w-fit cursor-pointer font-medium hover:text-campus-ai">✦ 匹配度怎么算？</summary>
        <p className="mt-1.5 rounded-xl bg-campus-ai-soft/60 px-3 py-2 leading-relaxed">
          向量相似度占 55%，类别、地点和时间各占 15%。无可用向量时退回标签分，缺少的线索按已知项重分权重。
        </p>
      </details>
      <ul aria-label="AI 匹配结果" className="grid gap-3.5 md:grid-cols-2">
        {matches.map(({ item, score, method, vector, tags, category, location, time, reason }) => {
          const high = score >= 80;
          const dimensions = [
            [vector === undefined ? "标签" : "向量", vector ?? tags],
            ["类别", category],
            ["地点", location],
            ["时间", time],
          ] as const;

          return (
            <li key={item.id} className={`campus-panel match-card ${high ? "match-card--high" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="match-ring" style={{ ["--score-deg" as string]: `${Math.round(score * 3.6)}deg` }} aria-hidden="true">
                    <span>{score}%</span>
                  </div>
                  <div>
                    <span className="match-percent">{score}<small>%</small></span>
                    <p className="text-xs font-medium text-campus-muted">综合匹配度</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="match-method-pill">
                    {method === "embedding" ? "✦ 跨模态向量" : "标签召回"}
                  </span>
                  {high && <span className="match-badge">高度匹配</span>}
                </div>
              </div>

              <div className="flex items-center gap-3">
                {item.imageUrl ? (
                  <Image unoptimized src={item.imageUrl} alt="" width={64} height={64}
                    className="size-16 shrink-0 rounded-xl border border-campus-line object-cover" />
                ) : (
                  <div className="match-thumb-placeholder" aria-hidden="true">
                    {item.category.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold leading-snug wrap-break-word sm:text-lg">
                    <Link className="hover:text-campus-ai hover:underline" href={itemHref(item.id)}>
                      {item.title}
                    </Link>
                  </h3>
                  <p className="mt-0.5 text-xs text-campus-muted sm:text-sm wrap-break-word">{formatItemLocation(item)}</p>
                  <time className="text-xs text-campus-muted" dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                </div>
              </div>

              <p className="rounded-xl bg-campus-ai-soft/55 px-3 py-2 text-xs leading-relaxed text-campus-ink/85 sm:text-sm">
                {reason}
              </p>

              <dl className="match-bars">
                {dimensions.map(([label, value], index) => (
                  <div key={label} data-primary={index === 0} data-missing={value === undefined}>
                    <dt>{label}</dt>
                    <dd>
                      <span className="match-track" aria-hidden="true">
                        <i style={{ width: (value ?? 0) + "%" }} />
                      </span>
                      <span>{value === undefined ? "—" : value + "%"}</span>
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="flex items-center justify-between border-t border-campus-line/80 pt-2.5">
                <span className="text-xs text-campus-muted">{item.category}{item.color ? ` · ${item.color}` : ""}</span>
                <Link href={itemHref(item.id)} className="text-sm font-semibold text-campus-ai hover:underline">
                  {item.type === "found" ? "去核验认领 →" : "查看详情 →"}
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
