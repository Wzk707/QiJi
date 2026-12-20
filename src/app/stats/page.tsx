import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";

export const metadata = { title: "数据看板 · 智寻校园" };
export const dynamic = "force-dynamic";

function Ranking({
  title,
  subtitle,
  entries,
  accent = "brand",
}: {
  title: string;
  subtitle: string;
  entries: CampusDashboard["locations"];
  accent?: "brand" | "ai";
}) {
  const max = Math.max(1, ...entries.map((entry) => entry.count));
  return (
    <section className="campus-panel p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold sm:text-xl">{title}</h2>
        <span className="text-xs text-campus-muted">{subtitle}</span>
      </div>
      <ol className="mt-5 space-y-4">
        {entries.map(({ label, count }, i) => (
          <li key={label}>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="rank-number" data-top={i < 3 ? String(i + 1) : undefined}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="grow font-medium">{label}</span>
              <strong className="font-bold tabular-nums">{count} 件</strong>
            </div>
            <span aria-hidden="true" className={`rank-track ${accent === "ai" ? "rank-track--ai" : ""}`}>
              <i style={{ width: `${Math.round((100 * count) / max)}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function StatsPage() {
  const data = await campusDashboard();
  const rateNum = data.monthlyLost ? Math.round((100 * data.monthlyRecovered) / data.monthlyLost) : 0;
  const rate = data.monthlyLost ? `${rateNum}%` : "—";

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-6 sm:py-9">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-campus-soft px-3 py-1 text-xs font-semibold text-campus-deep">
              莆田学院校园服务统计
            </span>
            {data.simulated && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                含校园模拟数据
              </span>
            )}
          </div>
          <h1 className="app-page-title mt-2">数据看板</h1>
          <p className="mt-1.5 text-sm text-campus-muted">
            {data.month} · 实时汇总校园失物登记、高发地标与寻回趋势
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="dashboard-stat">
          <h2>本月寻回率</h2>
          <strong>{rate}</strong>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-brand" style={{ width: `${rateNum}%` }} />
          </div>
          <p>本月登记 {data.monthlyLost} 件，已寻回 {data.monthlyRecovered} 件</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>累计寻回件数</h2>
          <strong>
            {data.totalRecovered} <small>件</small>
          </strong>
          <p>自平台启用以来，通过 AI 匹配与核验闭环成功归还</p>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Ranking title="丢失高发地点排行" subtitle="莆田学院真实校园地标" entries={data.locations} accent="brand" />
        <Ranking title="高频丢失物品排行" subtitle="按物品类型统计" entries={data.objects} accent="ai" />
      </div>
    </main>
  );
}
