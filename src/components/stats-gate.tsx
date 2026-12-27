"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useDemoRole, useSwitchDemoRole } from "./demo-shell";

const roleLabel = {
  loser: "车主",
  finder: "上报人",
  admin: "管理员",
} as const;

export function StatsAdminGate({
  children,
  demoMode = true,
  serverAuthorized = false,
}: {
  children: ReactNode;
  demoMode?: boolean;
  serverAuthorized?: boolean;
}) {
  const role = useDemoRole();
  const switchRole = useSwitchDemoRole();

  if (serverAuthorized || (demoMode && role === "admin")) return <>{children}</>;

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width py-10 sm:py-16">
      <section className="campus-panel mx-auto max-w-md space-y-4 p-6 text-center sm:p-8" aria-labelledby="stats-restricted-heading">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-campus-soft text-campus-brand" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="11" width="16" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        </div>
        <div className="space-y-1.5">
          <h1 id="stats-restricted-heading" className="text-base font-bold text-campus-ink">
            治理看板仅管理员可见
          </h1>
          <p className="text-xs leading-relaxed text-campus-muted">
            {demoMode
              ? `当前为「${roleLabel[role]}」视角。运营统计与全校分布仅向管理员开放。`
              : "正式模式下需通过服务端管理员授权后方可访问全校治理数据看板。"}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Link href="/" className="campus-button campus-button--secondary min-h-9 px-4 text-xs">
            返回首页
          </Link>
          {demoMode && (
            <button
              type="button"
              className="campus-button min-h-9 px-4 text-xs"
              onClick={() => switchRole("admin")}
            >
              切换管理员视角
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
