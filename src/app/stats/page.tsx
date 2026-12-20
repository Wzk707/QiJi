import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";
export const metadata = { title: "数据看板 · 智寻校园" };
export const dynamic = "force-dynamic";

function Ranking({title,entries,bars}:{title:string;entries:CampusDashboard["locations"];bars?:boolean}) {
  const max = Math.max(1,...entries.map(entry => entry.count));
  return <section className="campus-panel p-5 sm:p-7"><h2 className="text-xl font-bold">{title}</h2>
    <ol className="mt-5 space-y-4">{entries.map(({label,count},i)=><li key={label}>
      <div className="flex items-baseline gap-3"><span aria-hidden="true" className="rank-number">{String(i+1).padStart(2,"0")}</span>
        <span className="grow">{label}</span><strong>{count} 件</strong></div>
      {bars && <span aria-hidden="true" className="rank-track"><i style={{width:100*count/max+"%"}} /></span>}
    </li>)}</ol></section>;
}

export default async function StatsPage() {
  const data = await campusDashboard();
  const rate = data.monthlyLost ? Math.round(100*data.monthlyRecovered/data.monthlyLost)+"%" : "—";
  return <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-6 sm:py-10">
    <header><h1 className="app-page-title">数据看板</h1><p className="mt-2 text-campus-muted">{data.month}{data.simulated && " · 含校园模拟数据"}</p></header>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="dashboard-stat"><h2>本月寻回率</h2><strong>{rate}</strong><p>本月登记 {data.monthlyLost} 件，已寻回 {data.monthlyRecovered} 件</p></section>
      <section className="dashboard-stat"><h2>累计寻回件数</h2><strong>{data.totalRecovered} <small>件</small></strong><p>自平台启用以来</p></section>
    </div>
    <div className="grid gap-4 md:grid-cols-2"><Ranking title="丢失高发地点排行" entries={data.locations} bars/><Ranking title="高频丢失物品排行" entries={data.objects}/></div>
  </main>;
}
