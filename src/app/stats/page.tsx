import { CampusZoneMap } from "@/components/campus-zone-map";
import { StatsAdminGate } from "@/components/stats-gate";
import { StatsAdminLink } from "@/components/stats-admin-link";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";
import { storageEngineInfo } from "@/lib/db/store";

export const metadata = { title: "数据看板 · 智寻校园" };
export const dynamic = "force-dynamic";

function LocationRanking({ entries }: { entries: CampusDashboard["locations"] }) {
  const scale = Math.max(1, ...entries.map((entry) => entry.count));
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">高发地点分布</h2>
        <span className="text-xs text-campus-muted">寻物记录</span>
      </div>
      <ol className="mt-3 space-y-2.5">
        {entries.map(({ label, count }, i) => (
          <li key={label}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className={i === 0 ? "font-semibold text-campus-ink" : "font-medium text-slate-700"}>{label}</span>
              <strong className="font-bold text-campus-navy tabular-nums">{count} 件</strong>
            </div>
            <span aria-hidden="true" className={`rank-track ${i === 0 ? "rank-track--top" : ""}`}>
              <i style={{ width: `${Math.round((100 * count) / scale)}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ObjectGrid({ entries }: { entries: CampusDashboard["objects"] }) {
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">常见遗失类别</h2>
        <span className="text-xs text-campus-muted">寻物记录</span>
      </div>
      <ul className="mt-3.5 grid grid-cols-2 gap-2.5">
        {entries.map(({ label, count }) => (
          <li key={label} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
            <span className="truncate text-slate-600">{label}</span>
            <strong className="shrink-0 font-bold text-campus-navy tabular-nums">{count} 件</strong>
          </li>
        ))}
      </ul>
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
  const storage = storageEngineInfo();
  const rateNum = data.monthlyLost ? Math.round((100 * data.monthlyRecovered) / data.monthlyLost) : 0;
  const rate = data.monthlyLost ? `${rateNum}%` : "—";
  const matchSpeed = formatMatchDuration(data.averageMatchDurationMs);

  return (
    <StatsAdminGate>
      <main id="campus-content" tabIndex={-1}>
      {/* Deep Maritime Navy Executive Metrics Hero Band */}
      <section className="navy-band pt-2 pb-6 sm:pt-4 sm:pb-7" aria-label="核心运营指标">
        <div className="campus-width space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">数据看板</h1>
              <span className="text-xs text-white/65">
                {data.month}{data.simulated ? ` · 含 ${data.demoCount} 条模拟数据` : ""}
              </span>
            </div>
            <StatsAdminLink
              storageLabel={storage.engine === "sqlite" ? `SQLite WAL v${storage.schemaVersion}` : "本地存储"}
            />
          </div>

          <dl className="grid grid-cols-3 gap-3 sm:max-w-2xl sm:gap-8">
            <div>
              <dt className="text-xs text-white/65">本月寻回率</dt>
              <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">{rate}</dd>
            </div>
            <div>
              <dt className="text-xs text-white/65">累计寻回</dt>
              <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                {data.totalRecovered}<span className="ml-0.5 text-sm font-medium text-white/75">件</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-white/65">平均匹配耗时</dt>
              <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                {matchSpeed.value}{matchSpeed.unit && <span className="ml-0.5 text-sm font-medium text-white/75">{matchSpeed.unit}</span>}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="campus-width space-y-4 py-4 pb-10 sm:py-6">
        <div className="grid gap-4 md:grid-cols-2">
          <LocationRanking entries={data.locations} />
          <ObjectGrid entries={data.objects} />
        </div>

        <CampusZoneMap
          places={data.zonePlaces}
          totalItems={data.totalItems}
          mappedPlaceItems={data.mappedPlaceItems}
          unmappedPlaceItems={data.unmappedPlaceItems}
        />
      </div>
    </main>
    </StatsAdminGate>
  );
}
