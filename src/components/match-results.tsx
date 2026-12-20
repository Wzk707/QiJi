"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { itemHref } from "@/lib/api-client";
import { formatItemLocation, type DiscoveryMatch } from "@/types/api";
import { formatCampusDate } from "./item-card";

const phases = ["正在理解描述…", "正在比对物品库…", "正在计算匹配度…"];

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
    <div className="space-y-2.5">
      <ul aria-label="AI 匹配结果" className="grid gap-3 md:grid-cols-2">
        {matches.map(({ item, score, vector, tags, category, location, time, reason }) => {
          const high = score >= 80;
          const dimensions = [
            [vector === undefined ? "标签" : "向量", vector ?? tags],
            ["类别", category],
            ["地点", location],
            ["时间", time],
          ] as const;

          return (
            <li key={item.id} className={`campus-panel match-card ${high ? "match-card--high" : ""}`}>
              <div className="flex items-start gap-3">
                <div className="match-ring" style={{ ["--score-deg" as string]: `${Math.round(score * 3.6)}deg` }}>
                  <span>{score}%</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="min-w-0 truncate text-base font-bold leading-snug">
                      <Link className="hover:text-campus-ai hover:underline" href={itemHref(item.id)}>
                        {item.title}
                      </Link>
                    </h3>
                    {high && <span className="match-badge shrink-0">高匹配</span>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-campus-muted">
                    {formatItemLocation(item)} · <time dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
                  </p>
                </div>
                {item.imageUrl && (
                  <Image unoptimized src={item.imageUrl} alt="" width={48} height={48}
                    className="size-12 shrink-0 rounded-lg border border-campus-line object-cover" />
                )}
              </div>

              <p className="text-xs leading-relaxed text-campus-muted">{reason}</p>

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

              <div className="flex items-center justify-between pt-0.5 text-xs">
                <span className="text-campus-muted">{item.category}{item.color ? ` · ${item.color}` : ""}</span>
                <Link href={itemHref(item.id)} className="font-semibold text-campus-ai hover:underline">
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
