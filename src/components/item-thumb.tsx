"use client";

import Image from "next/image";
import { useState } from "react";
import type { ItemCategory } from "@/types/api";

const categoryMeta: Record<ItemCategory, { icon: string; tone: string }> = {
  证件卡包: { icon: "🪪", tone: "bg-sky-50 text-sky-700 border-sky-200/70" },
  电子数码: { icon: "🎧", tone: "bg-indigo-50 text-indigo-700 border-indigo-200/70" },
  书籍文具: { icon: "📓", tone: "bg-violet-50 text-violet-700 border-violet-200/70" },
  生活用品: { icon: "☂️", tone: "bg-emerald-50 text-emerald-700 border-emerald-200/70" },
  衣物饰品: { icon: "🧢", tone: "bg-amber-50 text-amber-700 border-amber-200/70" },
  其他: { icon: "🔑", tone: "bg-stone-100 text-stone-600 border-stone-200/80" },
};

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
  const [failedSrc, setFailedSrc] = useState<string>();
  const broken = !src || failedSrc === src;
  const meta = categoryMeta[category] ?? categoryMeta["其他"];
  const boxClass = size === "match" ? "size-12 rounded-lg" : "size-[4.35rem] rounded-xl";

  if (broken) {
    return (
      <div
        aria-hidden="true"
        className={`${boxClass} shrink-0 flex flex-col items-center justify-center gap-0.5 border ${meta.tone} select-none`}
      >
        <span className={size === "match" ? "text-lg leading-none" : "text-2xl leading-none"}>{meta.icon}</span>
        {size === "card" && (
          <span className="max-w-full truncate px-1 text-[10px] font-medium opacity-80">{category.slice(0, 2)}</span>
        )}
      </div>
    );
  }

  return (
    <Image
      unoptimized
      src={src}
      alt={alt}
      width={size === "match" ? 48 : 72}
      height={size === "match" ? 48 : 72}
      onError={() => setFailedSrc(src)}
      className={`${boxClass} shrink-0 border border-black/5 bg-campus-bg object-cover`}
    />
  );
}
