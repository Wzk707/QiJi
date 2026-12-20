"use client";

import Link from "next/link";
import { MatchAlert } from "./match-alert";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { DemoRole } from "@/types/api";

const RoleContext = createContext<DemoRole>("loser");

export function useDemoRole() {
  return useContext(RoleContext);
}

export function DemoShell({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<DemoRole>("loser");
  const pathname = usePathname();
  const publishing = pathname === "/publish";
  return (
    <RoleContext.Provider value={role}>
      <a href="#campus-content" className="skip-link">跳到正文</a>
      <header className="app-header">
        <div className="campus-width flex min-h-16 items-center justify-between gap-2 sm:gap-5">
          <Link href="/" className="flex min-h-12 shrink-0 items-center gap-2.5 font-bold tracking-tight sm:text-lg">
            <span className="brand-symbol" aria-hidden="true">寻</span>
            智寻校园
          </Link>
          <nav className="app-nav" aria-label="主要导航">
            <Link href="/" aria-current={pathname === "/" ? "page" : pathname.startsWith("/items/") ? "location" : undefined}>
              <span className="app-nav-icon app-nav-icon--board" aria-hidden="true" />
              <span>广场</span>
            </Link>
            <Link href="/publish" aria-current={publishing ? "page" : undefined}>
              <span className="app-nav-icon app-nav-icon--publish" aria-hidden="true" />
              <span>发布物品</span>
            </Link>
            <Link href="/stats" aria-current={pathname === "/stats" ? "page" : undefined}>
              <span className="app-nav-icon app-nav-icon--stats" aria-hidden="true" />
              <span>数据看板</span>
            </Link>
            <Link href="/agent" className="agent-nav-link" aria-current={pathname === "/agent" ? "page" : undefined}>
              <span className="app-nav-icon app-nav-icon--agent" aria-hidden="true" />
              <span>小智</span>
            </Link>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <label htmlFor="demo-role" className="text-xs font-medium text-campus-muted sm:text-sm">演示身份</label>
            <select id="demo-role" className="campus-control app-role" value={role} onChange={(event) => setRole(event.target.value as DemoRole)}>
              <option value="loser">失主</option>
              <option value="finder">拾主</option>
              <option value="admin">管理员</option>
            </select>
          </div>
        </div>
      </header>
      <MatchAlert />
      {children}
    </RoleContext.Provider>
  );
}
