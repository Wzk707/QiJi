"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { DemoRole } from "@/types/api";

const RoleContext = createContext<DemoRole>("loser");

export function useDemoRole() {
  return useContext(RoleContext);
}

export function DemoShell({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<DemoRole>("loser");
  return (
    <RoleContext.Provider value={role}>
      <a href="#campus-content" className="skip-link">跳到正文</a>
      <header className="border-b border-campus-line bg-white">
        <div className="campus-width flex min-h-18 flex-wrap items-center justify-between gap-x-5 gap-y-2 py-2">
          <Link href="/" className="flex min-h-12 items-center gap-3 text-lg font-bold tracking-tight">
            <span className="brand-symbol" aria-hidden="true">寻</span>
            智寻校园
          </Link>
          <div className="flex items-center gap-2.5">
            <Link href="/publish" className="campus-button px-3">发布物品</Link>
            <label htmlFor="demo-role" className="text-sm text-campus-muted">演示身份</label>
            <select id="demo-role" className="campus-control" value={role} onChange={(event) => setRole(event.target.value as DemoRole)}>
              <option value="loser">失主</option>
              <option value="finder">拾主</option>
              <option value="admin">管理员</option>
            </select>
          </div>
        </div>
      </header>
      {children}
    </RoleContext.Provider>
  );
}
