import { headers } from "next/headers";
import Link from "next/link";
import { hasAdminCredentialFromHeaders, isDemoModeEnabled } from "@/app/api/_session";
import { CampusZoneMap } from "@/components/campus-zone-map";
import { StatsAdminGate } from "@/components/stats-gate";
import { StatsAdminLink } from "@/components/stats-admin-link";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";

export const metadata = { title: "治理看板 · 骑迹" };
export const dynamic = "force-dynamic";

function ViolationHotspots({ entries }: { entries: CampusDashboard["violationHotspots"] }) {
  const max = Math.max(1, ...entries.map((e) => e.count));
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">违停高发点位</h2>
        <Link href="/bikes" className="text-xs font-semibold text-campus-brand hover:underline">去处理 ›</Link>
      </div>
      {entries.length === 0 ? (
        <p className="mt-3 text-xs text-campus-muted">暂无违停记录。</p>
      ) : (
        <ol className="mt-3 space-y-2.5">
          {entries.map((entry, i) => (
            <li key={entry.label}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className={i === 0 ? "break-words font-semibold text-campus-ink" : "break-words font-medium text-slate-700"}>
                  {entry.label}
                </span>
                <strong className="shrink-0 font-bold text-campus-navy tabular-nums">{entry.count} 条</strong>
              </div>
              <span aria-hidden="true" className={`rank-track ${i === 0 ? "rank-track--top" : ""}`}>
                <i style={{ width: `${Math.round((100 * entry.count) / max)}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ParkingOrderRanking({ entries }: { entries: CampusDashboard["parkingHeatRanking"] }) {
  const max = Math.max(1, ...entries.map((e) => e.pendingViolationsCount));
  return (
    <section className="campus-panel p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-campus-ink">未结违停排行</h2>
        <span className="text-xs text-campus-muted">登记 · 违停</span>
      </div>
      <ol className="mt-3 space-y-2.5">
        {entries.map((entry, i) => {
          const total = entry.pendingViolationsCount;
          return (
            <li key={entry.id}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className={i === 0 ? "break-words font-semibold text-campus-ink" : "break-words font-medium text-slate-700"}>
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

export default async function StatsPage() {
  const demoMode = isDemoModeEnabled();
  const serverAuthorized = hasAdminCredentialFromHeaders(await headers());

  // Production mode: enforce server-side admin authorization BEFORE reading or rendering governance metrics.
  if (!demoMode && !serverAuthorized) {
    return (
      <StatsAdminGate demoMode={false} serverAuthorized={false}>
        <></>
      </StatsAdminGate>
    );
  }

  const data = await campusDashboard();

  return (
    <StatsAdminGate demoMode={demoMode} serverAuthorized={serverAuthorized}>
      <main id="campus-content" tabIndex={-1}>
        <section className="navy-band py-5 sm:py-6" aria-label="治理核心指标">
          <div className="campus-width space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-campus-ink sm:text-2xl">治理决策看板</h1>
                <span className="text-xs text-campus-muted">{data.month} · PTU 校园自行车</span>
              </div>
              <StatsAdminLink />
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-6 sm:gap-4">
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">车辆登记数</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-campus-ink tabular-nums">
                  {data.registeredBikesCount}<span className="ml-0.5 text-xs font-medium text-campus-muted">辆</span>
                </dd>
              </div>
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">待处理违停</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-campus-terra tabular-nums">
                  {data.pendingViolationsCount + data.notifiedViolationsCount}
                  <span className="ml-1 text-xs font-medium text-campus-muted">/ {data.totalViolationsCount}</span>
                </dd>
              </div>
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">违停结案率</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-campus-brand tabular-nums">
                  {data.violationResolveRate === null ? "—" : `${data.violationResolveRate}%`}
                </dd>
                <p className="mt-0.5 text-[11px] text-campus-muted tabular-nums">
                  {data.totalViolationsCount > 0 ? `已结案 ${data.resolvedViolationsCount}/${data.totalViolationsCount}` : "暂无记录"}
                </p>
              </div>
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">挪车响应率</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-campus-brand tabular-nums">
                  {data.moveResponseRate === null ? "—" : `${data.moveResponseRate}%`}
                </dd>
                <p className="mt-0.5 text-[11px] text-campus-muted tabular-nums">
                  {data.moveRequestTotal > 0 ? `已响应 ${data.moveRequestHandled}/${data.moveRequestTotal}` : "暂无记录"}
                </p>
              </div>
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">待清理僵尸车</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-campus-ink tabular-nums">
                  {data.activeZombiesCount}<span className="ml-0.5 text-xs font-medium text-campus-muted">辆</span>
                </dd>
              </div>
              <div className="rounded-xl border border-campus-line bg-campus-bg/70 p-3">
                <dt className="text-xs text-campus-muted">累计迁移车次</dt>
                <dd className="mt-1 text-2xl font-bold text-campus-brand tabular-nums"><Link href="/moves" className="hover:underline">{data.relocatedCount}</Link></dd>
              </div>
            </dl>
          </div>
        </section>

        <div className="campus-width space-y-4 py-4 pb-10 sm:py-6">
          <div className="grid gap-4 md:grid-cols-2">
            <ViolationHotspots entries={data.violationHotspots} />
            <ParkingOrderRanking entries={data.parkingHeatRanking} />
          </div>

          <section className="campus-panel p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="font-bold">近七日工单</h2>
              <Link className="text-sm text-campus-terra" href="/agent?service=overdue">超 24 小时未结 {data.overdue} 单 ›</Link>
            </div>
            <p className="my-3 text-xs"><span className="text-campus-brand">■ 新增</span>　<span className="text-campus-terra">■ 结案</span></p>
            <div className="grid grid-cols-7 text-center text-xs tabular-nums">
              {data.trend.map(d=><div key={d.date}>
                <div className="mb-2 flex h-24 items-end justify-center gap-1 border-b border-campus-line">
                  {[d.reported,d.closed].map((n,i)=><div key={i} className="w-1/3 max-w-6">
                    {n}<div className={i?"rounded-t bg-campus-terra":"rounded-t bg-campus-brand"}
                      style={{height:72*n/Math.max(1,...data.trend.flatMap(t=>[t.reported,t.closed]))}}/>
                  </div>)}
                </div>{d.date}
              </div>)}
            </div>
          </section>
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
