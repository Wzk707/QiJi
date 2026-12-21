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
  证件卡包: { icon: "🪪", label: "证件卡包", tone: "bg-sky-50/90 text-sky-700 border-sky-200/60" },
  电子数码: { icon: "🎧", label: "电子数码", tone: "bg-indigo-50/90 text-indigo-700 border-indigo-200/60" },
  书籍文具: { icon: "📓", label: "书籍文具", tone: "bg-violet-50/90 text-violet-700 border-violet-200/60" },
  生活用品: { icon: "☂️", label: "生活用品", tone: "bg-emerald-50/90 text-emerald-700 border-emerald-200/60" },
  衣物饰品: { icon: "🧢", label: "衣物饰品", tone: "bg-amber-50/90 text-amber-700 border-amber-200/60" },
  其他: { icon: "📦", label: "校园物品", tone: "bg-stone-100/90 text-stone-600 border-stone-200/70" },
};

const titleMatchers: Array<[RegExp, ThumbMeta]> = [
  [/眼镜|墨镜/u, { icon: "👓", label: "眼镜", tone: "bg-sky-50/90 text-sky-700 border-sky-200/60" }],
  [/围巾|手套/u, { icon: "🧣", label: "围巾", tone: "bg-amber-50/90 text-amber-700 border-amber-200/60" }],
  [/帽/u, { icon: "🧢", label: "帽子", tone: "bg-amber-50/90 text-amber-700 border-amber-200/60" }],
  [/钥匙/u, { icon: "🔑", label: "钥匙", tone: "bg-stone-100/90 text-stone-700 border-stone-200/70" }],
  [/U盘|u盘|硬盘/u, { icon: "💾", label: "存储", tone: "bg-indigo-50/90 text-indigo-700 border-indigo-200/60" }],
  [/耳机/u, { icon: "🎧", label: "耳机", tone: "bg-indigo-50/90 text-indigo-700 border-indigo-200/60" }],
  [/伞/u, { icon: "☂️", label: "雨伞", tone: "bg-emerald-50/90 text-emerald-700 border-emerald-200/60" }],
  [/杯|水壶/u, { icon: "🥤", label: "水杯", tone: "bg-emerald-50/90 text-emerald-700 border-emerald-200/60" }],
  [/笔袋|文具/u, { icon: "✏️", label: "笔袋", tone: "bg-violet-50/90 text-violet-700 border-violet-200/60" }],
  [/笔记|书|课本/u, { icon: "📓", label: "书籍", tone: "bg-violet-50/90 text-violet-700 border-violet-200/60" }],
  [/卡|钱包|身份证/u, { icon: "🪪", label: "卡证", tone: "bg-sky-50/90 text-sky-700 border-sky-200/60" }],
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
  size?: "card" | "match" | "cover";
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
  const isCover = size === "cover";
  const boxClass = isCover
    ? "h-full w-full"
    : size === "match"
      ? "size-12 rounded-lg"
      : "size-[4.35rem] rounded-xl";

  if (!src || activeCount > MAX_RETRIES) {
    return (
      <div
        aria-hidden="true"
        className={`${boxClass} shrink-0 flex flex-col items-center justify-center gap-1 ${isCover ? "" : "border"} ${meta.tone} select-none`}
      >
        <span className={isCover ? "text-3xl leading-none" : size === "match" ? "text-lg leading-none" : "text-2xl leading-none"}>
          {meta.icon}
        </span>
        {(isCover || size === "card") && (
          <span className={`max-w-full truncate px-2 font-semibold opacity-75 ${isCover ? "text-xs" : "text-[10px]"}`}>
            {meta.label}
          </span>
        )}
      </div>
    );
  }

  if (activeWaiting) {
    return <div aria-hidden="true" className={`${boxClass} campus-skeleton shrink-0 ${isCover ? "rounded-none" : "border border-black/5"}`} />;
  }

  return (
    <Image
      unoptimized
      src={retryUrl(src, activeCount)}
      alt={alt}
      width={isCover ? 480 : size === "match" ? 48 : 72}
      height={isCover ? 300 : size === "match" ? 48 : 72}
      onError={() => {
        const next = activeCount + 1;
        setRetryState({ src, count: next, waiting: next <= MAX_RETRIES });
      }}
      className={`${boxClass} shrink-0 ${isCover ? "" : "border border-black/5"} bg-campus-bg object-cover`}
    />
  );
}
