import Link from "next/link";
import { CampusZoneMap } from "@/components/campus-zone-map";
import { formatCampusDate } from "@/components/item-card";
import { hasEmbedding } from "@/lib/ai/embedding-vector.mjs";
import { campusDashboard, type CampusDashboard } from "@/lib/campus-dashboard";
import { readDatabase, storageEngineInfo } from "@/lib/db/store";
import { getJobQueueSummary } from "@/lib/domain/jobs";
import { snapshotTelemetry } from "@/lib/domain/telemetry";

export const metadata = { title: "数据与架构看板 · 智寻校园" };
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
        <h2 className="text-lg font-bold tracking-tight sm:text-xl">{title}</h2>
        <span className="text-xs text-campus-muted">{scope}</span>
      </div>
      <ol className="mt-5 space-y-4">
        {entries.map(({ label, count }, i) => (
          <li key={label}>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="rank-number" data-top={i < 3 ? String(i + 1) : undefined}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="grow text-sm font-medium sm:text-[15px]">{label}</span>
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
  const jobs = getJobQueueSummary();
  const telemetry = snapshotTelemetry();
  const embeddedCount = db.items.filter(({ embedding }) => hasEmbedding(embedding)).length;
  const embeddedPct = db.items.length ? Math.round((100 * embeddedCount) / db.items.length) : 0;
  const zhipuReady = Boolean(process.env.ZHIPU_API_KEY?.trim());
  const dashscopeReady = Boolean(process.env.DASHSCOPE_API_KEY?.trim());

  const rateNum = data.monthlyLost ? Math.round((100 * data.monthlyRecovered) / data.monthlyLost) : 0;
  const rate = data.monthlyLost ? `${rateNum}%` : "—";
  const matchSpeed = formatMatchDuration(data.averageMatchDurationMs);

  return (
    <main id="campus-content" tabIndex={-1} className="campus-width space-y-6 py-6 sm:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-campus-line pb-5">
        <div>
          <div className="editorial-kicker">
            <span className="size-1.5 rounded-full bg-campus-ai" aria-hidden="true" />
            <span>校园运营指标 · 企业级系统可观测性</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <h1 className="app-page-title">数据与架构看板</h1>
            {data.simulated && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                含 {data.demoCount} 条校园模拟数据
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-campus-muted sm:text-sm">
            {data.month} · 全站共 {data.totalItems} 条记录 · 更新于{" "}
            <time dateTime={data.updatedAt}>{formatCampusDate(data.updatedAt)}</time>
          </p>
        </div>
        <Link href="/me" className="campus-button campus-button--secondary min-h-9 px-3.5 text-xs">
          前往管理员审计台 →
        </Link>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <section className="dashboard-stat">
          <h2>本月寻回率</h2>
          <strong>{rate}</strong>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-campus-soft" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-brand" style={{ width: `${rateNum}%` }} />
          </div>
          <p>寻物登记 {data.monthlyLost} 件 · 已找回 {data.monthlyRecovered} 件</p>
        </section>
        <section className="dashboard-stat">
          <h2>累计归还件数</h2>
          <strong>
            {data.totalRecovered} <small>件</small>
          </strong>
          <p>含寻物结案与双向确认交接记录</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>✦ AI 首次匹配耗时</h2>
          <strong>
            {matchSpeed.value} {matchSpeed.unit && <small>{matchSpeed.unit}</small>}
          </strong>
          <p>发布到跨模态 AI 命中候选均值</p>
        </section>
        <section className="dashboard-stat dashboard-stat--ai">
          <h2>✦ 768 维索引覆盖</h2>
          <strong>
            {embeddedPct}%
          </strong>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-campus-ai-soft" aria-hidden="true">
            <div className="h-full rounded-full bg-campus-ai" style={{ width: `${embeddedPct}%` }} />
          </div>
          <p>已向量化 {embeddedCount}/{db.items.length} 件物品</p>
        </section>
      </div>

      <section aria-labelledby="arch-overview-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="arch-overview-heading" className="text-lg font-bold tracking-tight text-campus-ink sm:text-xl">
            平台企业级架构与实时运行状态
          </h2>
          <span className="arch-mono text-campus-muted">
            HTTP P95 {telemetry.http.p95Ms}ms · 5xx {telemetry.http.error5xx}
          </span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <article className="arch-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-campus-muted">ACID 事务存储</span>
              <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-campus-ink">
              {storage.engine === "sqlite" ? "SQLite 3 WAL" : storage.engine === "json" ? "本地文件引擎" : "内存降级态"}
            </p>
            <p className="text-xs leading-relaxed text-campus-muted">
              结构版本 v{storage.schemaVersion} · 9 张规范化关系表 · 不可变积分流水账本
            </p>
          </article>

          <article className="arch-card arch-card--ai">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-campus-ai">✦ 多模态 AI 管线</span>
              <span className={`size-2 rounded-full ${zhipuReady && dashscopeReady ? "bg-campus-ai" : "bg-amber-500"}`} aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-campus-ink">
              {zhipuReady && dashscopeReady ? "双模型在线" : "本地降级就绪"}
            </p>
            <p className="text-xs leading-relaxed text-campus-muted">
              智谱视觉/对话 + 百炼 768 维跨模态向量 · 超时自动降级规则
            </p>
          </article>

          <article className="arch-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-campus-muted">并发与一致性防护</span>
              <span className="size-2 rounded-full bg-campus-brand" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-campus-ink">Fencing Token 幂等</p>
            <p className="text-xs leading-relaxed text-campus-muted">
              跨进程租约占位防脑裂 · 业务与幂等同事务提交 · 防冒领服务端隔离
            </p>
          </article>

          <article className="arch-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-campus-muted">事务型 Outbox 队列</span>
              <span className={`size-2 rounded-full ${jobs.failed === 0 ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-campus-ink tabular-nums">
              待处理 {jobs.pending} · 失败 {jobs.failed}
            </p>
            <p className="text-xs leading-relaxed text-campus-muted">
              向量补算原子入队 · 租约中断自动恢复 · 内容指纹防覆盖保护
            </p>
          </article>
        </div>
      </section>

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
