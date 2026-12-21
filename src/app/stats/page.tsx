import Link from "next/link";
import { CampusZoneMap } from "@/components/campus-zone-map";
import { formatCampusDate } from "@/components/item-card";
import { hasEmbedding } from "@/lib/ai/embedding-vector.mjs";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";
import { readDatabase, storageEngineInfo } from "@/lib/db/store";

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
    <section className="campus-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold tracking-tight sm:text-lg">{title}</h2>
        <span className="text-xs text-campus-muted">{scope}</span>
      </div>
      <ol className="mt-4 space-y-3.5">
        {entries.map(({ label, count }, i) => (
          <li key={label}>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="rank-number" data-top={i < 3 ? String(i + 1) : undefined}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="grow text-sm font-medium">{label}</span>
              <strong className="text-sm font-bold tabular-nums">{count} 件</strong>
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
  const [data, db] = await Promise.all([campusDashboard(), readDatabase()]);
  const storage = storageEngineInfo();
  const embeddedCount = db.items.filter(({ embedding }) => hasEmbedding(embedding)).length;
  const embeddedPct = db.items.length ? Math.round((100 * embeddedCount) / db.items.length) : 0;

  const rateNum = data.monthlyLost ? Math.round((100 * data.monthlyRecovered) / data.monthlyLost) : 0;
  const rate = data.monthlyLost ? `${rateNum}%` : "—";
  const matchSpeed = formatMatchDuration(data.averageMatchDurationMs);

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-5 py-5 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="app-page-title">数据看板</h1>
            {data.simulated && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                含 {data.demoCount} 条模拟数据
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-campus-muted">
            {data.month} · 共 {data.totalItems} 条 · 更新于 <time dateTime={data.updatedAt}>{formatCampusDate(data.updatedAt)}</time>
          </p>
        </div>
        <Link href="/me" className="text-xs font-semibold text-campus-muted hover:text-campus-brand hover:underline">
          {storage.engine === "sqlite" ? `SQLite WAL v${storage.schemaVersion}` : "本地存储"} · 管理台 →
        </Link>
      </header>

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <section className="dashboard-stat">
          <h2>本月寻回率</h2>
          <strong>{rate}</strong>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-campus-soft" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-brand" style={{ width: `${rateNum}%` }} />
          </div>
          <p>寻物 {data.monthlyLost} · 找回 {data.monthlyRecovered}</p>
        </section>
        <section className="dashboard-stat">
          <h2>累计寻回</h2>
          <strong>
            {data.totalRecovered} <small>件</small>
          </strong>
          <p>含结案与已交接</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>✦ 首次匹配耗时</h2>
          <strong>
            {matchSpeed.value} {matchSpeed.unit && <small>{matchSpeed.unit}</small>}
          </strong>
          <p>发布到 AI 命中均值</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>✦ AI 检索索引</h2>
          <strong>{embeddedPct}%</strong>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-campus-ai-soft" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-ai" style={{ width: `${embeddedPct}%` }} />
          </div>
          <p>已索引 {embeddedCount}/{db.items.length} 件</p>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Ranking title="高发地点" scope="寻物启事" entries={data.locations} accent="brand" />
        <Ranking title="高频遗失物品" scope="寻物启事" entries={data.objects} accent="ai" />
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
