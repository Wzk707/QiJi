import { CampusZoneMap } from "@/components/campus-zone-map";
import { formatCampusDate } from "@/components/item-card";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";

export const metadata = { title: "数据看板 · 智寻校园" };
export const dynamic = "force-dynamic";

function Ranking({
  title,
  scope,
  entries,
  accent = "brand",
}: {
  title: string;
  scope: string;
  entries: CampusDashboard["locations"];
  accent?: "brand" | "ai";
}) {
  const scale = Math.max(3, ...entries.map((entry) => entry.count));
  return (
    <section className="campus-panel p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold sm:text-xl">{title}</h2>
        <span className="text-xs text-campus-muted">{scope}</span>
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
              <i style={{ width: `${Math.round((100 * count) / scale)}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function formatMatchDuration(ms: number | null): { value: string; unit: string } {
  if (ms === null) return { value: "—", unit: "" };
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return { value: "<1", unit: "分钟" };
  if (minutes < 60) return { value: String(minutes), unit: "分钟" };
  const hours = Math.round((ms / 3_600_000) * 10) / 10;
  return { value: String(hours), unit: "小时" };
}

export default async function StatsPage() {
  const data = await campusDashboard();
  const rateNum = data.monthlyLost ? Math.round((100 * data.monthlyRecovered) / data.monthlyLost) : 0;
  const rate = data.monthlyLost ? `${rateNum}%` : "—";
  const matchSpeed = formatMatchDuration(data.averageMatchDurationMs);

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-6 sm:py-9">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="app-page-title">数据看板</h1>
            {data.simulated && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                含 {data.demoCount} 条校园模拟数据
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-campus-muted sm:text-sm">
            {data.month} · 全站共 {data.totalItems} 条记录 · 更新于{" "}
            <time dateTime={data.updatedAt}>{formatCampusDate(data.updatedAt)}</time>
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <section className="dashboard-stat">
          <h2>本月寻回率</h2>
          <strong>{rate}</strong>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-brand" style={{ width: `${rateNum}%` }} />
          </div>
          <p>本月寻物登记 {data.monthlyLost} 件，已找回 {data.monthlyRecovered} 件</p>
        </section>
        <section className="dashboard-stat">
          <h2>累计寻回件数</h2>
          <strong>
            {data.totalRecovered} <small>件</small>
          </strong>
          <p>含寻物已找回与招领已交接记录</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>✦ AI 首次匹配平均耗时</h2>
          <strong>
            {matchSpeed.value} {matchSpeed.unit && <small>{matchSpeed.unit}</small>}
          </strong>
          <p>从发布到 AI 首次命中候选物品</p>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Ranking title="寻物高发地点排行" scope="统计口径：寻物启事" entries={data.locations} accent="brand" />
        <Ranking title="高频遗失物品排行" scope="统计口径：寻物启事" entries={data.objects} accent="ai" />
      </div>

      <CampusZoneMap
        places={data.zonePlaces}
        totalItems={data.totalItems}
        mappedPlaceItems={data.mappedPlaceItems}
        unmappedPlaceItems={data.unmappedPlaceItems}
      />
    </main>
  );
}
