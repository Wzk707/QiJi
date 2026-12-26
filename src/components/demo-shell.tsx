"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { campusApi } from "@/lib/api-client";
import type { DemoRole } from "@/types/api";
import { MatchAlert } from "./match-alert";

const roleNames: Record<DemoRole, string> = { loser: "车主", finder: "上报人", admin: "管理员" };

const RoleContext = createContext<DemoRole>("loser");
const SwitchRoleContext = createContext<(next: DemoRole) => void>(() => {});
const roleStorageKey = "campus:demo-role";
const roleEvent = "campus:demo-role-changed";
let memoryRole: DemoRole = "loser";

function isDemoRole(value: unknown): value is DemoRole {
  return value === "loser" || value === "finder" || value === "admin";
}

function subscribeRole(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(roleEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(roleEvent, callback);
  };
}

function getRoleSnapshot(): DemoRole {
  try {
    const stored = sessionStorage.getItem(roleStorageKey);
    if (isDemoRole(stored)) return stored;
  } catch { /* Fall back to in-memory role. */ }
  return memoryRole;
}

function setStoredRole(next: DemoRole) {
  memoryRole = next;
  try { sessionStorage.setItem(roleStorageKey, next); } catch { /* Storage optional. */ }
  window.dispatchEvent(new Event(roleEvent));
}

export function useDemoRole() {
  return useContext(RoleContext);
}

export function useSwitchDemoRole() {
  return useContext(SwitchRoleContext);
}

function NavIcon({ kind }: { kind: "board" | "publish" | "bikes" | "stats" | "agent" | "me" }) {
  const props = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (kind) {
    case "board":
      return <svg {...props}><rect x="3.5" y="3.5" width="7" height="7" rx="1.2" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.2" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.2" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.2" /></svg>;
    case "publish":
      return <svg {...props}><rect x="3.5" y="3.5" width="17" height="17" rx="3.5" /><path d="M12 8v8M8 12h8" /></svg>;
    case "bikes":
      return <svg {...props}><circle cx="6.5" cy="16.5" r="3" /><circle cx="17.5" cy="16.5" r="3" /><path d="M6.5 16.5 10 9.5h4.5l3 7M10 9.5l-1.5-2.5H6.5M14.5 9.5l1.5-2.5h2" /></svg>;
    case "stats":
      return <svg {...props}><path d="M5 19v-7M12 19V6M19 19v-4M3 19h18" /></svg>;
    case "agent":
      return <svg {...props}><path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H9.5L5 19.5V16h-.5v-9.5Z" /></svg>;
    case "me":
      return <svg {...props}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.5-3.2 4-4.7 7-4.7s5.5 1.5 7 4.7" /></svg>;
  }
}

export function DemoShell({ children }: { children: ReactNode }) {
  const role = useSyncExternalStore<DemoRole>(subscribeRole, getRoleSnapshot, () => "loser");
  const pathname = usePathname();
  const navyHeader = pathname === "/" || pathname === "/bikes" || (pathname === "/stats" && role === "admin") || pathname === "/me";
  const [toast, setToast] = useState("");
  const [badge, setBadge] = useState<{ role: DemoRole; count: number }>();
  const meBadge = badge?.role === role ? badge.count : 0;
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    function applyBadge(targetRole: DemoRole, data: { reviews: Array<{ phase: string; finderConfirmed?: boolean }>; notifications: unknown[]; myClaims: Array<{ phase: string; claimantConfirmed?: boolean }> }) {
      const count = targetRole === "finder"
        ? data.reviews.filter(entry => entry.phase === "pending" || (entry.phase === "approved" && !entry.finderConfirmed)).length
        : targetRole === "admin"
          ? data.notifications.length
          : data.myClaims.filter(entry => entry.phase === "follow_up" || (entry.phase === "approved" && !entry.claimantConfirmed)).length;
      setBadge({ role: targetRole, count });
    }
    function handleMeData(event: Event) {
      const detail = (event as CustomEvent<{ role: DemoRole; data: Parameters<typeof applyBadge>[1] }>).detail;
      if (detail && detail.role === role) applyBadge(detail.role, detail.data);
    }
    async function checkPending() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const data = await campusApi.me(role, AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
        if (controller.signal.aborted) return;
        applyBadge(role, data);
      } catch { /* Silent background badge check. */ }
      finally { pending = false; }
    }
    window.addEventListener("campus:me-data", handleMeData);
    const onMePage = pathname === "/me";
    let poll: number | undefined;
    if (!onMePage) {
      void checkPending();
      poll = window.setInterval(checkPending, 5000);
      window.addEventListener("focus", checkPending);
      window.addEventListener("campus:me-updated", checkPending);
      document.addEventListener("visibilitychange", checkPending);
    }
    return () => {
      if (poll !== undefined) window.clearInterval(poll);
      controller.abort();
      window.removeEventListener("campus:me-data", handleMeData);
      if (!onMePage) {
        window.removeEventListener("focus", checkPending);
        window.removeEventListener("campus:me-updated", checkPending);
        document.removeEventListener("visibilitychange", checkPending);
      }
    };
  }, [role, pathname]);

  function switchRole(next: DemoRole) {
    setStoredRole(next);
    setToast(`已切换至「${roleNames[next]}」视角`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 1800);
  }

  const navLinks = (
    <>
      <Link href="/" aria-current={pathname === "/" ? "page" : pathname.startsWith("/items/") ? "location" : undefined}>
        <NavIcon kind="board" />
        <span>广场</span>
      </Link>
      <Link href="/publish" aria-current={pathname === "/publish" ? "page" : undefined}>
        <NavIcon kind="publish" />
        <span>发布</span>
      </Link>
      <Link href="/agent" aria-current={pathname === "/agent" ? "page" : undefined}>
        <NavIcon kind="agent" />
        <span>小智</span>
      </Link>
      <Link href="/bikes" aria-current={pathname === "/bikes" ? "page" : pathname.startsWith("/bikes/") ? "location" : undefined}>
        <NavIcon kind="bikes" />
        <span>停放</span>
      </Link>
      {role === "admin" && (
        <Link href="/stats" aria-current={pathname === "/stats" ? "page" : undefined}>
          <NavIcon kind="stats" />
          <span>看板</span>
        </Link>
      )}
      <Link href="/me" aria-current={pathname === "/me" ? "page" : undefined}
        aria-label={meBadge > 0 ? `${role === "admin" ? "管理台" : "我的"}，${meBadge} 条待处理` : undefined}>
        <span className="relative inline-flex">
          <NavIcon kind="me" />
          {meBadge > 0 && (
            <span className="nav-badge-dot" aria-hidden="true">
              {meBadge > 9 ? "9+" : meBadge}
            </span>
          )}
        </span>
        <span>{role === "admin" ? "管理台" : "我的"}</span>
      </Link>
    </>
  );

  return (
    <RoleContext.Provider value={role}>
      <SwitchRoleContext.Provider value={switchRole}>
        <a href="#campus-content" className="skip-link">跳到正文</a>
        <header className={`app-header${navyHeader ? " app-header--navy" : ""}`}>
          <div className="campus-width flex min-h-13 items-center justify-between gap-3">
            <Link href="/" className="flex min-h-10 shrink-0 items-baseline gap-2.5">
              <span className="brand-title text-[17px] font-bold tracking-tight text-campus-ink">骑迹</span>
              <span className="brand-sub text-xs font-medium text-campus-muted">PTU AI 校园自行车管理平台</span>
            </Link>
            <nav className="app-nav app-nav--desktop" aria-label="主要导航">
              {navLinks}
            </nav>
          </div>
        </header>
        <MatchAlert />
        {toast && (
          <div className="role-toast" role="status" aria-live="polite">
            <span>{toast}</span>
          </div>
        )}
        {children}
        <nav className="app-nav app-nav--mobile" aria-label="底部导航">
          {navLinks}
        </nav>
      </SwitchRoleContext.Provider>
    </RoleContext.Provider>
  );
}
