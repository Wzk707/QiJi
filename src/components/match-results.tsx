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
  return <div className="match-scan" role="status"><span aria-hidden="true" />
    {lookingForLost && step === 1 ? "正在比对寻物启事库…" : phases[step]}
  </div>;
}

export function scanDuration() {
  return new Promise<void>(resolve => setTimeout(resolve, 1500));
}

export function MatchCards({ matches }: { matches: DiscoveryMatch[] }) {
  if (!matches.length) return null;
  return <div className="space-y-2"><details className="text-sm text-campus-muted">
    <summary className="w-fit cursor-pointer">匹配度怎么算？</summary>
    <p className="mt-1">向量相似度占 55%，类别、地点和时间各占 15%。无可用向量时采用标签分，缺少的线索按已知项重分权重。</p>
  </details><ul aria-label="AI 匹配结果" className="grid gap-3 md:grid-cols-2">
    {matches.map(({ item, score, vector, tags, category, location, time, reason }) => <li key={item.id} className="campus-panel match-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="match-percent">{score}% <small>匹配度</small></span>
        {score >= 80 && <span className="match-badge">高度匹配</span>}
      </div>
      <div className="flex items-center gap-3">
        {item.imageUrl && <Image unoptimized src={item.imageUrl} alt="" width={56} height={56} className="size-14 rounded-xl object-cover" />}
        <div className="min-w-0"><h3 className="text-lg font-bold wrap-break-word"><Link className="hover:underline" href={itemHref(item.id)}>{item.title}</Link></h3>
          <p className="text-sm text-campus-muted">{formatItemLocation(item)}</p>
          <time className="text-sm text-campus-muted" dateTime={item.occurredAt}>{formatCampusDate(item.occurredAt)}</time>
        </div>
      </div>
      <p className="text-sm text-campus-muted">{reason}</p>
      <dl className="match-bars">{([[vector === undefined ? "标签相似度" : "向量相似度", vector ?? tags], ["类别一致度", category], ["地点接近度", location], ["时间接近度", time]] as const).map(([label,value]) =>
        <div key={label}><dt>{label}</dt><dd><span className="match-track" aria-hidden="true"><i style={{width: (value ?? 0) + "%"}} /></span>
          <span>{value === undefined ? "未提供" : value + "%"}</span></dd></div>)}</dl>
    </li>)}
  </ul></div>;
}
