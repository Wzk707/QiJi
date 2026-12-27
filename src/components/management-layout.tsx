import Link from "next/link";
import type { ReactNode } from "react";

const pages = [
  ["home", "/", "工作台"], ["fleet", "/manage?view=fleet", "车辆档案"],
  ["patrol", "/manage?view=patrol", "巡查任务"], ["report", "/manage?view=report", "治理月报"],
  ["tickets","/bikes","违停工单"], ["zombies","/bikes?tab=zombies","僵尸车治理"],
  ["moves","/moves","迁移管理"], ["stats","/stats","决策看板"], ["agent","/agent","小智助手"],
];

export function ManagementLayout({current, children}:{current:string; children:ReactNode}) {
  return <div className="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-6">
    <nav aria-label="管理业务" className="campus-panel grid grid-cols-4 p-1 lg:sticky lg:top-24 lg:grid-cols-1 lg:gap-1 lg:p-2 print:hidden">
      {pages.map(([id,href,label],index) => <Link key={id} href={href} aria-current={id===current?"page":undefined}
        className={(index>3?"hidden lg:flex ":"flex ")+(current===id?"bg-campus-brand text-campus-on-accent":"text-campus-ink hover:bg-campus-soft")+
          " min-h-11 items-center justify-center rounded-lg text-xs font-semibold lg:justify-start lg:px-4 lg:text-sm"}>
        {label}
      </Link>)}
    </nav>
    <div className="min-w-0 space-y-4">{children}</div>
  </div>;
}
