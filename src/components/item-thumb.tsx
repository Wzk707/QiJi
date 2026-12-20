"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ItemCategory } from "@/types/api";

interface ThumbMeta {
  icon: string;
  label: string;
  tone: string;
}

const categoryMeta: Record<ItemCategory, ThumbMeta> = {
  证件卡包: { icon: "🪪", label: "证件", tone: "bg-sky-50 text-sky-700 border-sky-200/70" },
  电子数码: { icon: "🎧", label: "数码", tone: "bg-indigo-50 text-indigo-700 border-indigo-200/70" },
  书籍文具: { icon: "📓", label: "文具", tone: "bg-violet-50 text-violet-700 border-violet-200/70" },
  生活用品: { icon: "☂️", label: "日用", tone: "bg-emerald-50 text-emerald-700 border-emerald-200/70" },
  衣物饰品: { icon: "🧢", label: "饰品", tone: "bg-amber-50 text-amber-700 border-amber-200/70" },
  其他: { icon: "📦", label: "物品", tone: "bg-stone-100 text-stone-600 border-stone-200/80" },
};

const titleMatchers: Array<[RegExp, ThumbMeta]> = [
  [/眼镜|墨镜/u, { icon: "👓", label: "眼镜", tone: "bg-sky-50 text-sky-700 border-sky-200/70" }],
  [/围巾|手套/u, { icon: "🧣", label: "围巾", tone: "bg-amber-50 text-amber-700 border-amber-200/70" }],
  [/帽/u, { icon: "🧢", label: "帽子", tone: "bg-amber-50 text-amber-700 border-amber-200/70" }],
  [/钥匙/u, { icon: "🔑", label: "钥匙", tone: "bg-stone-100 text-stone-700 border-stone-200/80" }],
  [/U盘|u盘|硬盘/u, { icon: "💾", label: "存储", tone: "bg-indigo-50 text-indigo-700 border-indigo-200/70" }],
  [/耳机/u, { icon: "🎧", label: "耳机", tone: "bg-indigo-50 text-indigo-700 border-indigo-200/70" }],
  [/伞/u, { icon: "☂️", label: "雨伞", tone: "bg-emerald-50 text-emerald-700 border-emerald-200/70" }],
  [/杯|水壶/u, { icon: "🥤", label: "水杯", tone: "bg-emerald-50 text-emerald-700 border-emerald-200/70" }],
  [/笔袋|文具/u, { icon: "✏️", label: "笔袋", tone: "bg-violet-50 text-violet-700 border-violet-200/70" }],
  [/笔记|书|课本/u, { icon: "📓", label: "书籍", tone: "bg-violet-50 text-violet-700 border-violet-200/70" }],
  [/卡|钱包|身份证/u, { icon: "🪪", label: "卡证", tone: "bg-sky-50 text-sky-700 border-sky-200/70" }],
];

function resolveThumbMeta(title: string, category: ItemCategory): ThumbMeta {
  const matched = titleMatchers.find(([pattern]) => pattern.test(title));
  return matched?.[1] ?? categoryMeta[category] ?? categoryMeta["其他"];
}

function retryUrl(src: string, attempt: number): string {
  if (attempt <= 0 || src.startsWith("data:")) return src;
  return `${src}${src.includes("?") ? "&" : "?"}r=${attempt}`;
}

const MAX_RETRIES = 3;

export function ItemThumb({
  src,
  alt,
  category,
  size = "card",
}: {
  src?: string;
  alt: string;
  category: ItemCategory;
  size?: "card" | "match";
}) {
  const [retryState, setRetryState] = useState<{ src: string; count: number; waiting: boolean }>({
    src: src ?? "",
    count: 0,
    waiting: false,
  });

  const activeCount = src && retryState.src === src ? retryState.count : 0;
  const activeWaiting = Boolean(src && retryState.src === src && retryState.waiting);

  useEffect(() => {
    if (!src || !activeWaiting) return;
    const delay = activeCount === 1 ? 300 : activeCount === 2 ? 900 : 1800;
    const timer = window.setTimeout(() => {
      setRetryState((prev) => (prev.src === src ? { ...prev, waiting: false } : prev));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [src, activeWaiting, activeCount]);

  const meta = resolveThumbMeta(alt, category);
  const boxClass = size === "match" ? "size-12 rounded-lg" : "size-[4.35rem] rounded-xl";

  if (!src || activeCount > MAX_RETRIES) {
    return (
      <div
        aria-hidden="true"
        className={`${boxClass} shrink-0 flex flex-col items-center justify-center gap-0.5 border ${meta.tone} select-none`}
      >
        <span className={size === "match" ? "text-lg leading-none" : "text-2xl leading-none"}>{meta.icon}</span>
        {size === "card" && (
          <span className="max-w-full truncate px-1 text-[10px] font-medium opacity-80">{meta.label}</span>
        )}
      </div>
    );
  }

  if (activeWaiting) {
    return <div aria-hidden="true" className={`${boxClass} campus-skeleton shrink-0 border border-black/5`} />;
  }

  return (
    <Image
      unoptimized
      src={retryUrl(src, activeCount)}
      alt={alt}
      width={size === "match" ? 48 : 72}
      height={size === "match" ? 48 : 72}
      onError={() => {
        const next = activeCount + 1;
        setRetryState({ src, count: next, waiting: next <= MAX_RETRIES });
      }}
      className={`${boxClass} shrink-0 border border-black/5 bg-campus-bg object-cover`}
    />
  );
}
