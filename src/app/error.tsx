"use client";

import Link from "next/link";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-14 sm:py-20">
      <div className="campus-panel mx-auto max-w-md space-y-4 p-7 text-center">
        <span className="mx-auto inline-grid size-12 place-items-center rounded-2xl bg-[#2b1a20] text-lg font-extrabold text-[#ff9aa2]">
          !
        </span>
        <h1 className="text-xl font-bold">页面加载遇到了一点问题</h1>
        <p className="text-sm text-campus-muted">
          请尝试重新加载页面，或先返回物品广场继续浏览。
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <button type="button" className="campus-button" onClick={reset}>重试加载</button>
          <Link href="/" className="campus-button campus-button--secondary">返回广场</Link>
        </div>
      </div>
    </main>
  );
}
