import { activeSqliteEngine } from "@/lib/db/store";
import type { AuditLogInput, AuditLogRecord } from "@/lib/db/sqlite-engine";

const BLOCKED_META_KEYS = /(?:secret|contact|token|key|password|evidence|answer|hint|cookie)/i;

const g = globalThis as typeof globalThis & { campusAuditRing?: AuditLogRecord[]; campusAuditSeq?: number };
const memoryAudits = (g.campusAuditRing ??= []);

function sanitizeMetadata(metadata?: AuditLogInput["metadata"]): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  if (!metadata) return clean;
  for (const [key, value] of Object.entries(metadata)) {
    if (BLOCKED_META_KEYS.test(key) || value === undefined) continue;
    clean[key] = typeof value === "string" ? value.slice(0, 120) : value;
  }
  return clean;
}

function maskActorId(actorId: string): string {
  const parts = actorId.split(":");
  if (parts.length === 2 && parts[0].length > 8) {
    return `${parts[0].slice(0, 8)}…:${parts[1]}`;
  }
  return actorId.slice(0, 32);
}

export function recordAudit(input: AuditLogInput): AuditLogRecord {
  const sanitized: AuditLogInput = {
    ...input,
    actorId: maskActorId(input.actorId),
    resourceId: input.resourceId.slice(0, 80),
    metadata: sanitizeMetadata(input.metadata),
  };

  let saved: AuditLogRecord;
  const engine = activeSqliteEngine();
  if (engine) {
    saved = engine.appendAuditLog(sanitized);
  } else {
    g.campusAuditSeq = (g.campusAuditSeq ?? 0) + 1;
    saved = { id: g.campusAuditSeq, ...sanitized, createdAt: new Date().toISOString() };
    memoryAudits.unshift(saved);
    if (memoryAudits.length > 100) memoryAudits.length = 100;
  }

  console.info(JSON.stringify({
    ts: saved.createdAt,
    level: "info",
    event: "audit",
    requestId: saved.requestId,
    actorRole: saved.actorRole,
    action: saved.action,
    resourceType: saved.resourceType,
    resourceId: saved.resourceId,
    outcome: saved.outcome,
  }));

  return saved;
}

export function recentAuditLogs(limit = 15): AuditLogRecord[] {
  const capped = Math.max(1, Math.min(limit, 50));
  const engine = activeSqliteEngine();
  if (engine) return engine.listAuditLogs(capped);
  return memoryAudits.slice(0, capped);
}
