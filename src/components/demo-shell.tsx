"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { campusApi } from "@/lib/api-client";
import type { DemoRole } from "@/types/api";
import { MatchAlert } from "./match-alert";

const roleNames: Record<DemoRole, string> = { loser: "失主", finder: "拾主", admin: "管理员" };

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

function NavIcon({ kind }: { kind: "board" | "publish" | "stats" | "agent" | "me" }) {
  const props = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (kind) {
    case "board":
      return <svg {...props}><rect x="3" y="4" width="7" height="7" rx="1.5" /><rect x="14" y="4" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="6" rx="1.5" /><rect x="14" y="14" width="7" height="6" rx="1.5" /></svg>;
    case "publish":
      return <svg {...props}><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8v8M8 12h8" /></svg>;
    case "stats":
      return <svg {...props}><path d="M5 19V11M12 19V6M19 19V14M3 19h18" /></svg>;
    case "agent":
      return <svg {...props}><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /></svg>;
    case "me":
      return <svg {...props}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.5-3.3 4-4.8 7-4.8s5.5 1.5 7 4.8" /></svg>;
  }
}

function AppNav({
  label,
  className,
  activeKey,
  children,
}: {
  label: string;
  className: string;
  activeKey?: string;
  children: ReactNode;
}) {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    const update = () => {
      const active = activeKey ? nav.querySelector<HTMLElement>(`[data-nav-key="${activeKey}"]`) : null;
      const navRect = nav.getBoundingClientRect();
      if (!active || navRect.width === 0) {
        indicator.style.opacity = "0";
        return;
      }
      const rect = active.getBoundingClientRect();
      const first = indicator.dataset.ready !== "true";
      if (first) indicator.style.transition = "none";
      indicator.style.width = `${rect.width}px`;
      indicator.style.height = `${rect.height}px`;
      indicator.style.transform = `translate3d(${rect.left - navRect.left}px, ${rect.top - navRect.top}px, 0)`;
      indicator.style.opacity = "1";
      if (first) {
        void indicator.offsetWidth;
        indicator.style.transition = "";
        indicator.dataset.ready = "true";
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    const active = activeKey ? nav.querySelector<HTMLElement>(`[data-nav-key="${activeKey}"]`) : null;
    if (active) observer.observe(active);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [activeKey]);

  return (
    <nav ref={navRef} className={className} aria-label={label} data-active={activeKey}>
      <span ref={indicatorRef} className="nav-indicator" aria-hidden="true" />
      {children}
    </nav>
  );
}

export function DemoShell({ children }: { children: ReactNode }) {
  const role = useSyncExternalStore<DemoRole>(subscribeRole, getRoleSnapshot, () => "loser");
  const pathname = usePathname();
  const publishing = pathname === "/publish";
  const [toast, setToast] = useState("");
  const [badge, setBadge] = useState<{ role: DemoRole; count: number }>();
  const meBadge = badge?.role === role ? badge.count : 0;
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function checkPending() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const data = await campusApi.me(role, AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
        if (controller.signal.aborted) return;
        const count = role === "finder"
          ? data.reviews.filter(entry => entry.phase === "pending" || (entry.phase === "approved" && !entry.finderConfirmed)).length
          : role === "admin"
            ? data.notifications.length
            : data.myClaims.filter(entry => entry.phase === "approved" && !entry.claimantConfirmed).length;
        setBadge({ role, count });
      } catch { /* Silent background badge check. */ }
      finally { pending = false; }
    }
    void checkPending();
    window.addEventListener("focus", checkPending);
    window.addEventListener("campus:me-updated", checkPending);
    document.addEventListener("visibilitychange", checkPending);
    return () => {
      controller.abort();
      window.removeEventListener("focus", checkPending);
      window.removeEventListener("campus:me-updated", checkPending);
      document.removeEventListener("visibilitychange", checkPending);
    };
  }, [role, pathname]);

  function switchRole(next: DemoRole) {
    setStoredRole(next);
    setToast(`已切换至「${roleNames[next]}」演示视角`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 1800);
  }

  const activeNavKey = pathname === "/" || pathname.startsWith("/items/")
    ? "board"
    : pathname === "/publish"
      ? "publish"
      : pathname === "/agent"
        ? "agent"
        : pathname === "/stats"
          ? "stats"
          : pathname === "/me"
            ? "me"
            : undefined;

  const navLinks = (
    <>
      <Link data-nav-key="board" href="/" aria-current={pathname === "/" ? "page" : pathname.startsWith("/items/") ? "location" : undefined}>
        <NavIcon kind="board" />
        <span>广场</span>
      </Link>
      <Link data-nav-key="publish" href="/publish" aria-current={publishing ? "page" : undefined}>
        <NavIcon kind="publish" />
        <span className="hidden lg:inline">发布物品</span>
        <span className="lg:hidden">发布</span>
      </Link>
      <Link data-nav-key="agent" href="/agent" className="agent-nav-link" aria-current={pathname === "/agent" ? "page" : undefined}>
        <NavIcon kind="agent" />
        <span>小智</span>
      </Link>
      <Link data-nav-key="stats" href="/stats" aria-current={pathname === "/stats" ? "page" : undefined}>
        <NavIcon kind="stats" />
        <span className="hidden lg:inline">数据看板</span>
        <span className="lg:hidden">看板</span>
      </Link>
      <Link data-nav-key="me" href="/me" className="relative" aria-current={pathname === "/me" ? "page" : undefined}
        aria-label={meBadge > 0 ? `我的，${meBadge} 条待处理` : undefined}>
        <NavIcon kind="me" />
        <span>我的</span>
        {meBadge > 0 && (
          <span className="nav-badge-dot" aria-hidden="true">
            {meBadge > 9 ? "9+" : meBadge}
          </span>
        )}
      </Link>
    </>
  );

  return (
    <RoleContext.Provider value={role}>
      <SwitchRoleContext.Provider value={switchRole}>
        <a href="#campus-content" className="skip-link">跳到正文</a>
        <header className="app-header">
          <div className="campus-width flex min-h-15 items-center justify-between gap-2 sm:gap-5">
            <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 font-bold tracking-tight">
              <span className="brand-symbol" aria-hidden="true">寻</span>
              <span className="flex items-baseline gap-2">
                <span className="text-[15.5px] font-extrabold tracking-tight text-campus-ink sm:text-base">智寻校园</span>
                <span className="hidden text-xs font-medium text-campus-muted sm:inline">莆田学院</span>
              </span>
            </Link>
            <AppNav label="主要导航" className="app-nav app-nav--desktop" activeKey={activeNavKey}>
              {navLinks}
            </AppNav>
            <div className="role-pill" data-role={role}>
              <span className="role-dot" aria-hidden="true" />
              <label htmlFor="demo-role" className="sr-only text-xs font-medium text-campus-muted sm:not-sr-only">演示身份</label>
              <select id="demo-role" aria-label="演示身份" className="app-role-select" value={role}
                onChange={(event) => switchRole(event.target.value as DemoRole)}>
                <option value="loser">失主</option>
                <option value="finder">拾主</option>
                <option value="admin">管理员</option>
              </select>
            </div>
          </div>
        </header>
        <MatchAlert />
        {toast && (
          <div className="role-toast" role="status" aria-live="polite">
            <span className="role-dot" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}
        {children}
        <AppNav label="底部导航" className="app-nav app-nav--mobile" activeKey={activeNavKey}>
          {navLinks}
        </AppNav>
      </SwitchRoleContext.Provider>
    </RoleContext.Provider>
  );
}
