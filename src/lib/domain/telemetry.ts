export interface ProviderTelemetry {
  calls: number;
  success: number;
  fallback: number;
  avgLatencyMs: number;
}

export interface TelemetrySnapshot {
  uptimeSec: number;
  http: {
    totalRequests: number;
    error4xx: number;
    error5xx: number;
    p50Ms: number;
    p95Ms: number;
    avgMs: number;
  };
  ai: {
    zhipu: ProviderTelemetry;
    dashscope: ProviderTelemetry;
  };
  match: {
    runs: number;
    avgLatencyMs: number;
    avgHits: number;
  };
}

interface ProviderBucket {
  calls: number;
  success: number;
  fallback: number;
  totalMs: number;
}

interface TelemetryState {
  startedAt: number;
  httpTotal: number;
  http4xx: number;
  http5xx: number;
  latencies: number[];
  ai: Record<"zhipu" | "dashscope", ProviderBucket>;
  matchRuns: number;
  matchTotalMs: number;
  matchTotalHits: number;
}

const g = globalThis as typeof globalThis & { campusTelemetry?: TelemetryState };
const state: TelemetryState = (g.campusTelemetry ??= {
  startedAt: Date.now(),
  httpTotal: 0,
  http4xx: 0,
  http5xx: 0,
  latencies: [],
  ai: {
    zhipu: { calls: 0, success: 0, fallback: 0, totalMs: 0 },
    dashscope: { calls: 0, success: 0, fallback: 0, totalMs: 0 },
  },
  matchRuns: 0,
  matchTotalMs: 0,
  matchTotalHits: 0,
});

function percentile(values: number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return Math.round(sorted[index]);
}

export function recordHttp(status: number, durationMs: number): void {
  state.httpTotal += 1;
  if (status >= 500) state.http5xx += 1;
  else if (status >= 400) state.http4xx += 1;
  state.latencies.push(Math.max(0, durationMs));
  if (state.latencies.length > 200) state.latencies.shift();
}

export function recordAiCall(
  provider: "zhipu" | "dashscope",
  ok: boolean,
  usedFallback: boolean,
  durationMs: number,
): void {
  const bucket = state.ai[provider];
  bucket.calls += 1;
  if (ok) bucket.success += 1;
  if (usedFallback) bucket.fallback += 1;
  bucket.totalMs += Math.max(0, durationMs);
}

export function recordMatch(durationMs: number, hitCount: number): void {
  state.matchRuns += 1;
  state.matchTotalMs += Math.max(0, durationMs);
  state.matchTotalHits += Math.max(0, hitCount);
}

function summarizeProvider(bucket: ProviderBucket): ProviderTelemetry {
  return {
    calls: bucket.calls,
    success: bucket.success,
    fallback: bucket.fallback,
    avgLatencyMs: bucket.calls ? Math.round(bucket.totalMs / bucket.calls) : 0,
  };
}

export function snapshotTelemetry(): TelemetrySnapshot {
  const sum = state.latencies.reduce((acc, value) => acc + value, 0);
  return {
    uptimeSec: Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000)),
    http: {
      totalRequests: state.httpTotal,
      error4xx: state.http4xx,
      error5xx: state.http5xx,
      p50Ms: percentile(state.latencies, 0.5),
      p95Ms: percentile(state.latencies, 0.95),
      avgMs: state.latencies.length ? Math.round(sum / state.latencies.length) : 0,
    },
    ai: {
      zhipu: summarizeProvider(state.ai.zhipu),
      dashscope: summarizeProvider(state.ai.dashscope),
    },
    match: {
      runs: state.matchRuns,
      avgLatencyMs: state.matchRuns ? Math.round(state.matchTotalMs / state.matchRuns) : 0,
      avgHits: state.matchRuns ? Number((state.matchTotalHits / state.matchRuns).toFixed(2)) : 0,
    },
  };
}
