"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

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

const roleOptions = [
  { value: "loser", label: "学生视角", hint: "登记 · 上报 · 找车" },
  { value: "admin", label: "管理员视角", hint: "治理 · 巡查 · 月报" },
] as const;

function RoleIcon({ admin }: { admin: boolean }) {
  const props = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  return admin
    ? <svg {...props}><path d="M12 3 5 6v5.2c0 4.3 2.8 7.6 7 9.8 4.2-2.2 7-5.5 7-9.8V6l-7-3Z" /><path d="m9.2 12 2 2 3.6-4" /></svg>
    : <svg {...props}><circle cx="12" cy="8.2" r="3.3" /><path d="M5.2 19.5c1.4-3.1 3.8-4.7 6.8-4.7s5.4 1.6 6.8 4.7" /></svg>;
}

export function RoleSwitcher({ role, onSwitch }: { role: DemoRole; onSwitch: (next: DemoRole) => void }) {
  const current = role === "admin" ? "admin" : "loser";
  const currentIndex = current === "admin" ? 1 : 0;
  const currentOption = roleOptions[currentIndex];
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(currentIndex);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function openMenu() {
    setActiveIndex(currentIndex);
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function choose(next: "loser" | "admin") {
    closeMenu(true);
    if (next !== current) onSwitch(next);
  }

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  return (
    <div ref={containerRef} className="role-switcher">
      <button
        ref={triggerRef}
        id="demo-role"
        type="button"
        className="role-switcher__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? "role-switcher-menu" : undefined}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <span className="role-switcher__icon" aria-hidden="true"><RoleIcon admin={current === "admin"} /></span>
        <span>{currentOption.label}</span>
        <svg className={`role-switcher__chevron${open ? " role-switcher__chevron--open" : ""}`} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          id="role-switcher-menu"
          className="role-switcher__menu"
          role="listbox"
          aria-labelledby="demo-role"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeMenu(true);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => (index + 1) % roleOptions.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((index) => (index - 1 + roleOptions.length) % roleOptions.length);
            } else if (event.key === "Home") {
              event.preventDefault();
              setActiveIndex(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActiveIndex(roleOptions.length - 1);
            } else if (event.key === "Tab") {
              setOpen(false);
            }
          }}
        >
          {roleOptions.map((option, index) => {
            const selected = option.value === current;
            return (
              <button
                key={option.value}
                ref={(node) => { optionRefs.current[index] = node; }}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={activeIndex === index ? 0 : -1}
                className={`role-switcher__option${selected ? " role-switcher__option--selected" : ""}`}
                onClick={() => choose(option.value)}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className="role-switcher__option-icon" aria-hidden="true">
                  <RoleIcon admin={option.value === "admin"} />
                </span>
                <span className="role-switcher__option-copy">
                  <span className="role-switcher__option-label">{option.label}</span>
                  <span className="role-switcher__option-hint">{option.hint}</span>
                </span>
                {selected && (
                  <svg className="role-switcher__check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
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

export function DemoShell({ children, demoMode = true }: { children: ReactNode; demoMode?: boolean }) {
  const role = useSyncExternalStore<DemoRole>(subscribeRole, getRoleSnapshot, () => "loser");
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const router=useRouter();
  function switchRole(next: DemoRole) {
    if(next!=="admin" && location.pathname==="/manage"){
      router.replace(new URLSearchParams(location.search).get("view")==="fleet"?"/archive":"/");
    }
    setStoredRole(next);
    setToast(`已切换至「${roleNames[next]}」视角`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 1800);
  }

  return (
    <RoleContext.Provider value={role}>
      <SwitchRoleContext.Provider value={switchRole}>
        <a href="#campus-content" className="skip-link">跳到正文</a>
        <header className="app-header">
          <div className="campus-width flex min-h-14 items-center justify-between gap-3">
            <Link href="/" className="flex min-h-10 shrink-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-campus-brand text-campus-on-accent shadow-xs" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="6.5" cy="16.5" r="3" />
                  <circle cx="17.5" cy="16.5" r="3" />
                  <path d="M6.5 16.5 10.5 9h4l3 7.5M10.5 9 9 6.5h2.5M14.5 9l1.5-2.5H18" />
                </svg>
              </span>
              <span className="flex items-center gap-2">
                <span className="brand-title text-[17px] font-bold tracking-tight text-campus-ink">骑迹</span>
                <span className="brand-divider h-3.5 w-px bg-campus-line" aria-hidden="true" />
                <span className="brand-sub text-xs font-medium text-campus-muted">PTU 校园骑行</span>
              </span>
            </Link>
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              {demoMode && <RoleSwitcher role={role} onSwitch={switchRole} />}
              <Suspense fallback={null}><AppNav role={role}/></Suspense>
            </div>
          </div>
        </header>
        {toast && (
          <div className="role-toast" role="status" aria-live="polite">
            <span>{toast}</span>
          </div>
        )}
        {children}
        <Suspense fallback={null}><AppNav mobile role={role}/></Suspense>
      </SwitchRoleContext.Provider>
    </RoleContext.Provider>
  );
}

function AppNav({role,mobile=false}:{role:DemoRole;mobile?:boolean}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const desk = pathname === "/manage" ? params.get("view") ?? "patrol" : "";
  const zones = role==="admin" && pathname==="/bikes" && params.get("tab")==="zones";
  const navItems: Array<{
    key: string;
    href: string;
    label: string;
    icon: "home" | "bikes" | "agent" | "archive" | "me";
    active: boolean;
  }> = [
    { key: "home", href: "/", label: role==="admin"?"工作台":"首页", icon: "home", active: pathname === "/" },
    { key: "bikes", href: "/bikes", label: role === "admin" ? "治理" : "上报", icon: "bikes", active: desk==="patrol" || (pathname === "/bikes" && !zones) || pathname.startsWith("/moves") },
    { key: "agent", href: "/agent", label: "小智", icon: "agent", active: pathname === "/agent" || pathname === "/find" },
    { key: "archive", href: role === "admin" ? "/manage?view=fleet" : "/archive", label: "档案", icon: "archive", active: desk==="fleet" || pathname === "/archive" || pathname.startsWith("/bikes/") },
    { key: "me", href: "/me", label: role === "admin" ? "管理" : "我的", icon: "me", active: zones || desk==="report" || pathname === "/me" || pathname === "/stats" },
  ];
  const activeNavIndex = navItems.findIndex((item) => item.active);
  const renderNavLinks = () => navItems.map((item) => (
    <Link key={item.key} href={item.href} aria-current={item.active ? "page" : undefined}>
      <NavIcon kind={item.icon} />
      <span>{item.label}</span>
    </Link>
  ));

  return mobile ? (
        <nav
          className="app-nav app-nav--mobile"
          aria-label="底部导航"
          data-active-index={activeNavIndex >= 0 ? activeNavIndex : undefined}
          style={activeNavIndex >= 0 ? ({ "--nav-index": activeNavIndex } as CSSProperties) : undefined}
        >
          <span className="app-nav__indicator" aria-hidden="true" />
          {renderNavLinks()}
        </nav>
  ) : (
              <nav className="app-nav app-nav--desktop" aria-label="主要导航">
                {renderNavLinks()}
              </nav>
  );
}
