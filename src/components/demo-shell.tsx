"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import type { DemoRole } from "@/types/api";

const roleNames: Record<DemoRole, string> = { loser: "学生", finder: "学生", admin: "管理员" };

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

function NavIcon({ kind }: { kind: "home" | "bikes" | "agent" | "archive" | "me" }) {
  const props = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (kind) {
    case "home":
      return <svg {...props}><rect x="3.5" y="3.5" width="7" height="7" rx="1.2" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.2" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.2" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.2" /></svg>;
    case "bikes":
      return <svg {...props}><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></svg>;
    case "agent":
      return <svg {...props}><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 3v-3a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h8M8 13h5"/></svg>;
    case "archive":
      return <svg {...props}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 10h7M8.5 14h4.5" /></svg>;
    case "me":
      return <svg {...props}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.5-3.2 4-4.7 7-4.7s5.5 1.5 7 4.7" /></svg>;
  }
}

export function DemoShell({ children }: { children: ReactNode }) {
  const role = useSyncExternalStore<DemoRole>(subscribeRole, getRoleSnapshot, () => "loser");
  const pathname = usePathname();
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function switchRole(next: DemoRole) {
    setStoredRole(next);
    setToast(`已切换至「${roleNames[next]}」视角`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 1800);
  }

  const navLinks = (
    <>
      <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
        <NavIcon kind="home" />
        <span>首页</span>
      </Link>
      <Link href="/bikes" aria-current={pathname === "/bikes" || pathname.startsWith("/moves") ? "page" : undefined}>
        <NavIcon kind="bikes" />
        <span>{role==="admin"?"治理":"上报"}</span>
      </Link>
      <Link href="/agent" aria-current={pathname === "/agent" || pathname === "/find" ? "page" : undefined}>
        <NavIcon kind="agent" /><span>小智</span>
      </Link>
      <Link href={role==="admin"?"/manage?view=fleet":"/archive"} aria-current={pathname === "/manage" || pathname === "/archive" || pathname.startsWith("/bikes/") ? "page" : undefined}>
        <NavIcon kind="archive" />
        <span>档案</span>
      </Link>
      <Link href="/me" aria-current={pathname === "/me" || pathname === "/stats" ? "page" : undefined}
        >
        <NavIcon kind="me" />
        <span>{role === "admin" ? "管理台" : "我的"}</span>
      </Link>
    </>
  );

  return (
    <RoleContext.Provider value={role}>
      <SwitchRoleContext.Provider value={switchRole}>
        <a href="#campus-content" className="skip-link">跳到正文</a>
        <header className="app-header">
          <div className="campus-width flex min-h-14 items-center justify-between gap-3">
            <Link href="/" className="flex min-h-10 shrink-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-campus-brand text-white shadow-xs" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="6.5" cy="16.5" r="3" />
                  <circle cx="17.5" cy="16.5" r="3" />
                  <path d="M6.5 16.5 10.5 9h4l3 7.5M10.5 9 9 6.5h2.5M14.5 9l1.5-2.5H18" />
                </svg>
              </span>
              <span className="flex items-center gap-2">
                <span className="brand-title text-[17px] font-bold tracking-tight text-campus-ink">骑迹</span>
                <span className="h-3.5 w-px bg-[#dfd8ca]" aria-hidden="true" />
                <span className="brand-sub text-xs font-medium text-campus-muted">PTU 校园骑行</span>
              </span>
            </Link>
            <nav className="app-nav app-nav--desktop" aria-label="主要导航">
              {navLinks}
            </nav>
          </div>
        </header>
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
