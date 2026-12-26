"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ItemCategory } from "@/types/api";

type IconKind = "mtb" | "road" | "commuter" | "shared";

function resolveIcon(title: string, category: ItemCategory): { kind: IconKind; label: string } {
  if (/共享|美团|小黄/u.test(title) || category === "共享单车") return { kind: "shared", label: "共享单车" };
  if (/公路|弯把/u.test(title) || category === "公路车") return { kind: "road", label: "公路车" };
  if (/通勤|折叠|永久|凤凰/u.test(title) || category === "通勤车") return { kind: "commuter", label: "通勤车" };
  return { kind: "mtb", label: "山地车" };
}

function PlaceholderSvg({ kind, size }: { kind: IconKind; size: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: kind === "shared" ? "#d97706" : "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  return (
    <svg {...props}>
      <circle cx="6.5" cy="17" r="3.2" />
      <circle cx="17.5" cy="17" r="3.2" />
      <path d="M6.5 17 10 9.5h4.5l3 7.5M10 9.5l2.5 7.5M8.5 7.5h3" />
    </svg>
  );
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
