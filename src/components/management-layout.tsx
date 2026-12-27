import Link from "next/link";

const pages = [
  ["violations", "/bikes", "违停工单"],
  ["patrol", "/manage?view=patrol", "巡查任务"],
  ["zombies", "/bikes?tab=zombies", "僵尸车"],
  ["moves", "/moves", "车辆迁移"],
] as const;

export function GovernanceNav({current}:{current:typeof pages[number][0]}) {
  return <nav aria-label="治理业务" className="grid grid-cols-4 border-b border-campus-line sm:flex sm:gap-7">
    {pages.map(([id,href,label])=>{
      const style="flex min-h-11 items-center justify-center border-b-2 text-sm font-semibold max-[350px]:text-xs ";
      return current===id
        ? <span key={id} aria-current="page" className={style+"border-campus-brand text-campus-brand"}>{label}</span>
        : <Link key={id} href={href} className={style+"border-transparent text-campus-muted hover:text-campus-ink"}>{label}</Link>;
    })}
  </nav>;
}
