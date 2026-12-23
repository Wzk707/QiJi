"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ItemCategory } from "@/types/api";

type IconKind = "card" | "device" | "book" | "umbrella" | "bottle" | "wear" | "key" | "glasses" | "box";

function resolveIcon(title: string, category: ItemCategory): { kind: IconKind; label: string } {
  if (/眼镜|墨镜/u.test(title)) return { kind: "glasses", label: "眼镜" };
  if (/钥匙/u.test(title)) return { kind: "key", label: "钥匙" };
  if (/伞/u.test(title)) return { kind: "umbrella", label: "雨伞" };
  if (/杯|水壶/u.test(title)) return { kind: "bottle", label: "水杯" };
  if (/卡|钱包|身份证/u.test(title)) return { kind: "card", label: "卡证" };
  if (/耳机|U盘|u盘|硬盘|充电/u.test(title)) return { kind: "device", label: "数码" };
  if (/笔记|书|课本|笔袋|文具/u.test(title)) return { kind: "book", label: "文具" };
  if (/帽|围巾|手套|衣/u.test(title)) return { kind: "wear", label: "衣物" };
  switch (category) {
    case "证件卡包": return { kind: "card", label: "证件" };
    case "电子数码": return { kind: "device", label: "数码" };
    case "书籍文具": return { kind: "book", label: "文具" };
    case "生活用品": return { kind: "bottle", label: "日用" };
    case "衣物饰品": return { kind: "wear", label: "衣物" };
    default: return { kind: "box", label: "物品" };
  }
}

function PlaceholderSvg({ kind, size }: { kind: IconKind; size: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (kind) {
    case "card":
      return <svg {...props}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></svg>;
    case "device":
      return <svg {...props}><path d="M4 13a8 8 0 0 1 16 0" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /></svg>;
    case "book":
      return <svg {...props}><path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z" /><path d="M9 8h5M9 12h4" /></svg>;
    case "umbrella":
      return <svg {...props}><path d="M4 12a8 8 0 0 1 16 0H4Z" /><path d="M12 12v6a2 2 0 0 1-4 0" /></svg>;
    case "bottle":
      return <svg {...props}><path d="M9 3h6v3l1.5 2v11a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V8L9 6V3Z" /><path d="M9 6h6" /></svg>;
    case "wear":
      return <svg {...props}><path d="M5 14a7 7 0 0 1 14 0v2H5v-2Z" /><path d="M3 16h18" /></svg>;
    case "key":
      return <svg {...props}><circle cx="8" cy="14" r="3.5" /><path d="m10.8 11.2 7.7-7.7M16 6l2.5 2.5M13.5 8.5l2 2" /></svg>;
    case "glasses":
      return <svg {...props}><circle cx="7" cy="13" r="3" /><circle cx="17" cy="13" r="3" /><path d="M10 13h4M4 13l1-5M20 13l-1-5" /></svg>;
    default:
      return <svg {...props}><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 10h16" /></svg>;
  }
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
  size = "row",
}: {
  src?: string;
  alt: string;
  category: ItemCategory;
  size?: "row" | "card" | "match" | "cover";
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

  const { kind, label } = resolveIcon(alt, category);
  const isCover = size === "cover";
  const boxClass = isCover
    ? "h-full w-full"
    : size === "match"
      ? "size-16 rounded-lg"
      : size === "card"
        ? "size-12 rounded-lg"
        : "size-[4.6rem] rounded-lg";
  const svgSize = isCover ? 34 : size === "card" ? 20 : 24;

  if (!src || activeCount > MAX_RETRIES) {
    return (
      <div
        aria-hidden="true"
        className={`${boxClass} shrink-0 flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 select-none`}
      >
        <PlaceholderSvg kind={kind} size={svgSize} />
        {(isCover || size === "row") && (
          <span className="text-[10.5px] font-medium text-slate-500">{label}</span>
        )}
      </div>
    );
  }

  if (activeWaiting) {
    return <div aria-hidden="true" className={`${boxClass} campus-skeleton shrink-0`} />;
  }

  return (
    <Image
      unoptimized
      src={retryUrl(src, activeCount)}
      alt={alt}
      width={isCover ? 480 : 148}
      height={isCover ? 300 : 148}
      onError={() => {
        const next = activeCount + 1;
        setRetryState({ src, count: next, waiting: next <= MAX_RETRIES });
      }}
      className={`${boxClass} shrink-0 bg-slate-100 object-cover`}
    />
  );
}
