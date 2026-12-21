import { activeSqliteEngine, readDatabase, storageEngineInfo } from "@/lib/db/store";
import { recentAuditLogs } from "@/lib/domain/audit";
import { getJobQueueSummary } from "@/lib/domain/jobs";
import { snapshotTelemetry } from "@/lib/domain/telemetry";
import type { AdminDiagnostics } from "@/types/api";
import { ApiError, json, respond } from "../../_http";
import { actor, hasAdminCredential } from "../../_session";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    if (!hasAdminCredential(request)) {
      throw new ApiError(403, "admin_required", "仅已授权管理员可查看运行诊断信息。");
    }
    const database = await readDatabase();
    const engine = activeSqliteEngine();
    const tables: Record<string, number> = engine
      ? engine.tableCounts()
      : {
          items: database.items.length,
          claims: database.claims.length,
          point_ledger: database.claims.filter((c) => Boolean(c.resolvedAt && c.finderId)).length,
          agent_tasks: database.agentTasks?.length ?? 0,
          claim_notices: database.claimNotices?.length ?? 0,
          background_jobs: 0,
          audit_logs: recentAuditLogs(50).length,
        };

    const payload: AdminDiagnostics = {
      storage: storageEngineInfo(),
      tables,
      jobs: getJobQueueSummary(),
      telemetry: snapshotTelemetry(),
      recentAudits: recentAuditLogs(12).map((entry) => ({
        id: entry.id,
        requestId: entry.requestId,
        actorRole: entry.actorRole,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        outcome: entry.outcome,
        createdAt: entry.createdAt,
      })),
    };
    return json<AdminDiagnostics>(payload);
  }, request);
}
