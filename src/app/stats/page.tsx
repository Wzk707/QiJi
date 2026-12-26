import { CampusZoneMap } from "@/components/campus-zone-map";
import { StatsAdminGate } from "@/components/stats-gate";
import { StatsAdminLink } from "@/components/stats-admin-link";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";

export const metadata = { title: "数据看板 · 骑迹" };
export const dynamic = "force-dynamic";

function ParkingHeatRanking({ entries }: { entries: CampusDashboard["parkingHeatRanking"] }) {
  const max = Math.max(1, ...entries.map((e) => e.registeredCount + e.openReportsCount + e.pendingViolationsCount));
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">停放点记录分布</h2>
        <span className="text-xs text-campus-muted">登记 · 动态 · 违停</span>
      </div>
      <ol className="mt-3 space-y-2.5">
        {entries.map((entry, i) => {
          const total = entry.registeredCount + entry.openReportsCount + entry.pendingViolationsCount;
          return (
            <li key={entry.id}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className={i === 0 ? "truncate font-semibold text-campus-ink" : "truncate font-medium text-slate-700"}>
                  {entry.zone} · {entry.name}
                </span>
                <strong className="shrink-0 font-bold text-campus-navy tabular-nums">
                  登记 {entry.registeredCount} · 违停 {entry.pendingViolationsCount}
                </strong>
              </div>
              <span aria-hidden="true" className={`rank-track ${i === 0 ? "rank-track--top" : ""}`}>
                <i style={{ width: `${Math.round((100 * total) / max)}%` }} />
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function VehicleTypeGrid({ entries }: { entries: CampusDashboard["objects"] }) {
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">车辆类型分布</h2>
        <span className="text-xs text-campus-muted">全校记录</span>
      </div>
      <ul className="mt-3.5 grid grid-cols-2 gap-2.5">
        {entries.map(({ label, count }) => (
          <li key={label} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
            <span className="truncate text-slate-600">{label}</span>
            <strong className="shrink-0 font-bold text-campus-navy tabular-nums">{count} 辆</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function StatsPage() {
  const data = await campusDashboard();
  const rate = data.lostCount > 0 ? `${data.recoveryRate}%` : "—";

  return (
    <StatsAdminGate>
      <main id="campus-content" tabIndex={-1}>
        <section className="navy-band pt-2 pb-6 sm:pt-4 sm:pb-7" aria-label="核心运营指标">
          <div className="campus-width space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">数据看板</h1>
                <span className="text-xs text-white/65">{data.month} · PTU 校园车辆运营概览</span>
              </div>
              <StatsAdminLink />
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5 sm:gap-6">
              <div>
                <dt className="text-xs text-white/65">车辆登记数</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                  {data.registeredBikesCount}<span className="ml-0.5 text-sm font-medium text-white/75">辆</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-white/65">报失数</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                  {data.lostCount}<span className="ml-0.5 text-sm font-medium text-white/75">辆</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-white/65">找回数</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                  {data.recoveredCount}<span className="ml-0.5 text-sm font-medium text-white/75">辆</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-white/65">找回率</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">{rate}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/65">违规停放数</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                  {data.pendingViolationsCount}
                  <span className="ml-1 text-xs font-medium text-white/70">/ {data.totalViolationsCount}</span>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <div className="campus-width space-y-4 py-4 pb-10 sm:py-6">
          <div className="grid gap-4 md:grid-cols-2">
            <ParkingHeatRanking entries={data.parkingHeatRanking} />
            <VehicleTypeGrid entries={data.objects} />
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
