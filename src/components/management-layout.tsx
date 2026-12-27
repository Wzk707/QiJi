import Link from "next/link";
import type { ReactNode } from "react";

const sections = [
  ["fleet", "/manage?view=fleet", "车辆档案"],
  ["patrol", "/manage?view=patrol", "巡查任务"], ["report", "/manage?view=report", "治理月报"],
] as const;

const pages = [
  ...sections,
  ["tickets","/bikes","违停工单"], ["zombies","/bikes?tab=zombies","僵尸车治理"],
  ["moves","/moves","迁移管理"], ["stats","/stats","决策看板"], ["agent","/agent","小智助手"],
];

export function ManagementLayout({current, children}:{current:string; children:ReactNode}) {
  return <div className="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-6">
    <nav aria-label="管理业务" className="campus-panel hidden lg:grid lg:sticky lg:top-24 lg:grid-cols-1 lg:gap-1 lg:p-2 print:hidden">
      {pages.map(([id,href,label])=>{
        const row="flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold ";
        return current===id
          ? <span key={id} aria-current="page" className={row+"bg-campus-brand text-campus-on-accent"}>{label}</span>
          : <Link key={id} href={href} className={row+"text-campus-ink hover:bg-campus-soft"}>{label}</Link>;
      })}
    </nav>
    <div className="min-w-0 space-y-4">{children}</div>
  </div>;
}

export function ArchiveTabs({current}:{current:typeof sections[number][0]}) {
  return <nav aria-label="档案业务" className="flex min-w-0 flex-1 items-center gap-5 max-[360px]:gap-3 lg:hidden print:hidden">
    {sections.map(([id,href,label])=>{
      const active=current===id;
      const style="relative inline-flex min-h-11 items-center whitespace-nowrap text-[15px] max-[360px]:text-sm font-semibold ";
      return active
        ? <span key={id} aria-current="page" className={style+"text-campus-brand"}>
            {label}<span className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-campus-brand"/>
          </span>
        : <Link key={id} href={href} className={style+"text-campus-muted hover:text-campus-ink"}>{label}</Link>;
    })}
  </nav>;
}
