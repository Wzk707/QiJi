"use client";

import Image from "next/image";
import { useState } from "react";

interface BikePhotoProps {
  src?: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  compact?: boolean;
}

export function BikePhoto({ src, alt, width, height, className = "", compact = false }: BikePhotoProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const broken = !src || failedSrc === src;

  if (broken) {
    return (
      <div
        role="img"
        aria-label={`${alt}（暂无照片）`}
        className={`flex flex-col items-center justify-center gap-1 rounded-lg border border-campus-line bg-campus-soft/50 text-campus-muted ${className}`}
      >
        <svg
          width={compact ? 18 : 28}
          height={compact ? 18 : 28}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="6" cy="17" r="3" />
          <circle cx="18" cy="17" r="3" />
          <path d="M6 17 10 9h4l4 8M10 9l-2-3h3M14 9l1.5-2.5H18" />
        </svg>
        <span className={compact ? "text-[10px] font-medium" : "text-xs font-medium"}>暂无照片</span>
      </div>
    );
  }

  return (
    <Image
      unoptimized
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      onError={() => setFailedSrc(src)}
    />
  );
}
