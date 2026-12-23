import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StoredItem } from "@/types/api";
import type { AgentPhotoDraft, StoredAgentTask } from "@/lib/ai/agent-tasks";
import type { ClaimNotice } from "@/types/claim";
import { hasEmbedding } from "@/lib/ai/embedding-vector.mjs";
import { itemEmbeddingFingerprint } from "@/lib/ai/embedding";
import { SQLITE_MIGRATIONS } from "./migrations";
import type { Database, StoredClaim } from "./store";

export interface AuditLogInput {
  requestId: string;
  actorId: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: "success" | "denied" | "failed";
  metadata?: Record<string, string | number | boolean | null | undefined>;
}

export interface AuditLogRecord extends AuditLogInput {
  id: number;
  createdAt: string;
}

export interface BackgroundJobRecord {
  id: string;
  kind: string;
  dedupeKey?: string;
  payload: Record<string, unknown>;
  status: "pending" | "running" | "completed" | "failed";
  attempts: number;
  maxAttempts: number;
  claimToken?: string;
  lastError?: string;
  runAfter: number;
  createdAt: string;
  updatedAt: string;
}

export interface IdempotencyRecord {
  scope: string;
  keyHash: string;
  payloadHash: string;
  statusCode: number;
  responseJson: string;
  expiresAt: number;
  ownerToken?: string;
}

export type IdempotencyReserveResult =
  | { state: "acquired"; ownerToken: string }
  | { state: "in_progress" }
  | { state: "conflict" }
  | { state: "completed"; record: IdempotencyRecord };

interface SqliteRunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

interface SqliteStatement {
  run(...params: unknown[]): SqliteRunResult;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

type SqliteModule = { DatabaseSync: new (path: string) => SqliteDatabase };

export const EMBEDDING_MODEL_NAME = "tongyi-embedding-vision-flash";
export const EMBEDDING_DIMENSION = 768;
const DEFAULT_JOB_LEASE_MS = 30_000;

const g = globalThis as typeof globalThis & { campusActiveSqliteEngines?: Set<string> };
const activeEngineIds = (g.campusActiveSqliteEngines ??= new Set<string>());
const SQLITE_BUSY_RETRY_MS = 5_000;

/** SQLite's journal_mode switch ignores busy_timeout and fails immediately with BUSY when another process holds the lock. */
export function isSqliteBusyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const detail = error as { errcode?: number; code?: string; message?: string };
  if (detail.errcode === 5 || detail.errcode === 6) return true;
  return /SQLITE_BUSY|SQLITE_LOCKED|database is locked|database table is locked|database schema is locked/i
    .test(`${detail.code ?? ""} ${detail.message ?? ""}`);
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists under another privilege level; ESRCH means it is gone.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function loadNodeSqlite(): SqliteModule | undefined {
  try {
    const getBuiltin = (process as typeof process & {
      getBuiltinModule?: (id: string) => unknown;
    }).getBuiltinModule;
    if (typeof getBuiltin === "function") {
      const mod = getBuiltin("node:sqlite") as SqliteModule | undefined;
      if (mod?.DatabaseSync) return mod;
    }
  } catch {
    // Fallback below if getBuiltinModule is unavailable.
  }
  return undefined;
}

export function isNodeSqliteAvailable(): boolean {
  return Boolean(loadNodeSqlite());
}

export class SqliteEngine {
  private readonly db: SqliteDatabase;
  private readonly engineId: string;
  public readonly filePath: string;
  public readonly journalMode: string;

  constructor(filePath: string) {
    const mod = loadNodeSqlite();
    if (!mod) throw new Error("node:sqlite is unavailable in this Node.js runtime");
    if (filePath !== ":memory:") {
      mkdirSync(dirname(filePath), { recursive: true });
    }
    this.engineId = randomUUID();
    this.filePath = filePath;
    this.db = new mod.DatabaseSync(filePath);
    // Set busy_timeout FIRST so concurrent processes waiting on locks never fail immediately.
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.journalMode = this.enableWalMode();
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.applyMigrationsWithRetry();
    activeEngineIds.add(this.engineId);
  }

  private enableWalMode(): string {
    const readMode = () => String(
      (this.db.prepare("PRAGMA journal_mode;").get() as { journal_mode?: string } | undefined)?.journal_mode ?? "",
    );
    let mode = readMode();
    if (mode.toLowerCase() === "wal") return mode;
    const deadline = Date.now() + SQLITE_BUSY_RETRY_MS;
    while (true) {
      try {
        const row = this.db.prepare("PRAGMA journal_mode = WAL;").get() as { journal_mode?: string } | undefined;
        mode = String(row?.journal_mode ?? readMode());
        if (mode.toLowerCase() === "wal") return mode;
        if (Date.now() >= deadline) throw new Error(`Unable to switch SQLite to WAL mode (current: ${mode || "unknown"})`);
      } catch (error) {
        if (!isSqliteBusyError(error) || Date.now() >= deadline) throw error;
      }
      sleepSync(20 + Math.floor(Math.random() * 40));
    }
  }

  private applyMigrationsWithRetry(): void {
    const deadline = Date.now() + SQLITE_BUSY_RETRY_MS;
    while (true) {
      try {
        this.applyMigrations();
        return;
      } catch (error) {
        if (!isSqliteBusyError(error) || Date.now() >= deadline) throw error;
        sleepSync(20 + Math.floor(Math.random() * 40));
      }
    }
  }

  private applyMigrations() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);
    const applied = new Set(
      (this.db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>)
        .map((row) => row.version),
    );
    const insertMigration = this.db.prepare(
      "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
    );
    for (const migration of SQLITE_MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      this.inTransaction(() => {
        const exists = this.db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(migration.version);
        if (exists) return;
        this.db.exec(migration.sql);
        insertMigration.run(migration.version, migration.name, new Date().toISOString());
      });
    }
  }

  public inTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (error) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // Ignore secondary rollback error.
      }
      throw error;
    }
  }

  public schemaVersion(): number {
    const row = this.db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get() as { v?: number } | undefined;
    return Number(row?.v ?? 0);
  }

  public integrityCheck(): string {
    const row = this.db.prepare("PRAGMA quick_check;").get() as Record<string, unknown> | undefined;
    return String(row ? Object.values(row)[0] ?? "unknown" : "unknown");
  }

  public backupTo(destinationPath: string): void {
    mkdirSync(dirname(destinationPath), { recursive: true });
    const escaped = destinationPath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}';`);
  }

  public hasItems(): boolean {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM items").get() as { count: number };
    return row.count > 0;
  }

  public readSnapshot(): Database {
    const itemRows = this.db.prepare("SELECT * FROM items ORDER BY rowid ASC").all() as Array<Record<string, unknown>>;
    const items: StoredItem[] = itemRows.map((row) => {
      const embedding = typeof row.embedding_json === "string" ? (JSON.parse(row.embedding_json) as number[]) : undefined;
      return {
        item: {
          id: String(row.id),
          type: row.type as StoredItem["item"]["type"],
          title: String(row.title),
          category: row.category as StoredItem["item"]["category"],
          location: row.location as StoredItem["item"]["location"],
          campusPlaceId: row.campus_place_id ? (String(row.campus_place_id) as StoredItem["item"]["campusPlaceId"]) : undefined,
          locationDetail: row.location_detail ? String(row.location_detail) : undefined,
          color: String(row.color ?? ""),
          tags: JSON.parse(String(row.tags_json ?? "[]")) as string[],
          description: String(row.description),
          imageUrl: row.image_url ? String(row.image_url) : undefined,
          status: row.status as StoredItem["item"]["status"],
          isDemo: Boolean(row.is_demo),
          canVerify: Boolean(row.can_verify),
          occurredAt: String(row.occurred_at),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
        },
        ownerId: row.owner_id ? String(row.owner_id) : undefined,
        secretHint: row.secret_hint ? String(row.secret_hint) : undefined,
        privatePlace: row.private_place ? String(row.private_place) : undefined,
        privateTime: row.private_time ? String(row.private_time) : undefined,
        contactInfo: row.contact_info ? String(row.contact_info) : undefined,
        hasReportedTime: row.has_reported_time === null || row.has_reported_time === undefined
          ? undefined
          : Boolean(row.has_reported_time),
        firstMatchedAt: row.first_matched_at ? String(row.first_matched_at) : undefined,
        embedding: hasEmbedding(embedding) ? embedding : undefined,
      };
    });

    const claimRows = this.db.prepare("SELECT * FROM claims ORDER BY rowid ASC").all() as Array<Record<string, unknown>>;
    const claims: StoredClaim[] = claimRows.map((row) => ({
      id: String(row.id),
      itemId: String(row.item_id),
      claimantName: String(row.claimant_name),
      passed: Boolean(row.passed),
      status: row.status as StoredClaim["status"],
      method: row.method ? (row.method as StoredClaim["method"]) : undefined,
      evidence: row.evidence ? String(row.evidence) : undefined,
      applicantId: row.applicant_id ? String(row.applicant_id) : undefined,
      finderId: row.finder_id ? String(row.finder_id) : undefined,
      failures: Number(row.failures ?? 0),
      score: row.score === null || row.score === undefined ? undefined : Number(row.score),
      round: typeof row.round_json === "string" ? (JSON.parse(row.round_json) as StoredClaim["round"]) : undefined,
      note: row.note ? String(row.note) : undefined,
      claimantConfirmed: Boolean(row.claimant_confirmed),
      finderConfirmed: Boolean(row.finder_confirmed),
      resolvedAt: row.resolved_at ? String(row.resolved_at) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));

    const taskRows = this.db.prepare("SELECT * FROM agent_tasks ORDER BY seq ASC").all() as Array<Record<string, unknown>>;
    const agentTasks: StoredAgentTask[] = taskRows.map((row) => ({
      id: String(row.id),
      session: row.session_id ? String(row.session_id) : undefined,
      intent: (row.intent === "found" ? "found" : "lost"),
      details: JSON.parse(String(row.details_json)),
      clues: JSON.parse(String(row.clues_json)),
      embedding: typeof row.embedding_json === "string" ? (JSON.parse(row.embedding_json) as number[]) : undefined,
      initial: JSON.parse(String(row.initial_json ?? "[]")),
      updates: JSON.parse(String(row.updates_json ?? "[]")),
    }));

    const photoRows = this.db.prepare("SELECT * FROM agent_photo_drafts").all() as Array<Record<string, unknown>>;
    const agentPhotoDrafts: AgentPhotoDraft[] = photoRows.map((row) => ({
      id: String(row.id),
      session: String(row.session_id),
      embedding: JSON.parse(String(row.embedding_json)) as number[],
      expiresAt: Number(row.expires_at),
    }));

    const noticeRows = this.db.prepare("SELECT * FROM claim_notices ORDER BY seq ASC").all() as Array<Record<string, unknown>>;
    const claimNotices: Array<ClaimNotice & { recipient: string }> = noticeRows.map((row) => ({
      id: String(row.id),
      recipient: String(row.recipient),
      itemId: String(row.item_id),
      title: String(row.title),
      text: String(row.text),
      createdAt: String(row.created_at),
    }));

    return { version: 1, items, claims, agentTasks, agentPhotoDrafts, claimNotices };
  }

  public writeSnapshot(database: Database): void {
    this.inTransaction(() => {
      this.writeSnapshotLocked(database);
    });
  }

  public writeSnapshotLocked(database: Database): void {
    this.writeSnapshotDiffLocked(
      { version: 1, items: [], claims: [], agentTasks: [], agentPhotoDrafts: [], claimNotices: [] },
      database,
    );
  }

  /** Writes only rows changed between the transaction-start baseline and the mutated database. */
  public writeSnapshotDiffLocked(baseline: Database, database: Database): void {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const nextItemIds = new Set(database.items.map(({ item }) => item.id));
    const nextClaims = database.claims.filter((claim) => nextItemIds.has(claim.itemId));
    const nextClaimIds = new Set(nextClaims.map((claim) => claim.id));
    const baselineItemById = new Map(baseline.items.map((record) => [record.item.id, record]));
    const baselineClaimById = new Map(baseline.claims.map((claim) => [claim.id, claim]));

    const deleteClaim = this.db.prepare("DELETE FROM claims WHERE id = ?");
    for (const claim of baseline.claims) {
      if (!nextClaimIds.has(claim.id)) deleteClaim.run(claim.id);
    }
    const deleteItem = this.db.prepare("DELETE FROM items WHERE id = ?");
    for (const record of baseline.items) {
      if (!nextItemIds.has(record.item.id)) deleteItem.run(record.item.id);
    }

    const upsertItem = this.db.prepare(`
      INSERT INTO items (
        id, type, title, category, location, campus_place_id, location_detail, color, tags_json,
        description, image_url, status, is_demo, can_verify, occurred_at, created_at, updated_at,
        owner_id, secret_hint, private_place, private_time, contact_info, has_reported_time,
        first_matched_at, embedding_json, embedding_model, embedding_dim, embedding_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type, title = excluded.title, category = excluded.category, location = excluded.location,
        campus_place_id = excluded.campus_place_id, location_detail = excluded.location_detail, color = excluded.color,
        tags_json = excluded.tags_json, description = excluded.description, image_url = excluded.image_url,
        status = excluded.status, is_demo = excluded.is_demo, can_verify = excluded.can_verify,
        occurred_at = excluded.occurred_at, created_at = excluded.created_at, updated_at = excluded.updated_at,
        owner_id = excluded.owner_id, secret_hint = excluded.secret_hint, private_place = excluded.private_place,
        private_time = excluded.private_time, contact_info = excluded.contact_info,
        has_reported_time = excluded.has_reported_time, first_matched_at = excluded.first_matched_at,
        embedding_json = excluded.embedding_json, embedding_model = excluded.embedding_model,
        embedding_dim = excluded.embedding_dim,
        embedding_updated_at = COALESCE(items.embedding_updated_at, excluded.embedding_updated_at)
    `);
    const nowIso = new Date().toISOString();
    for (const record of database.items) {
      const before = baselineItemById.get(record.item.id);
      if (before && same(before, record)) continue;
      const { item } = record;
      const validVec = hasEmbedding(record.embedding);
      upsertItem.run(
        item.id, item.type, item.title, item.category, item.location,
        item.campusPlaceId ?? null, item.locationDetail ?? null, item.color ?? "",
        JSON.stringify(item.tags ?? []), item.description, item.imageUrl ?? null,
        item.status, item.isDemo ? 1 : 0, item.canVerify ? 1 : 0,
        item.occurredAt, item.createdAt, item.updatedAt,
        record.ownerId ?? null, record.secretHint ?? null, record.privatePlace ?? null,
        record.privateTime ?? null, record.contactInfo ?? null,
        record.hasReportedTime === undefined ? null : (record.hasReportedTime ? 1 : 0),
        record.firstMatchedAt ?? null,
        validVec ? JSON.stringify(record.embedding) : null,
        validVec ? EMBEDDING_MODEL_NAME : null,
        validVec ? EMBEDDING_DIMENSION : null,
        validVec ? nowIso : null,
      );
    }

    const upsertClaim = this.db.prepare(`
      INSERT INTO claims (
        id, item_id, claimant_name, passed, status, method, evidence,
        applicant_id, finder_id, failures, score, round_json, note,
        claimant_confirmed, finder_confirmed, resolved_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        claimant_name = excluded.claimant_name, passed = excluded.passed, status = excluded.status,
        method = excluded.method, evidence = excluded.evidence, applicant_id = excluded.applicant_id,
        finder_id = excluded.finder_id, failures = excluded.failures, score = excluded.score,
        round_json = excluded.round_json, note = excluded.note,
        claimant_confirmed = excluded.claimant_confirmed, finder_confirmed = excluded.finder_confirmed,
        resolved_at = excluded.resolved_at, updated_at = excluded.updated_at
    `);
    const insertLedger = this.db.prepare(`
      INSERT OR IGNORE INTO point_ledger (actor_id, claim_id, item_id, delta, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const claim of nextClaims) {
      const before = baselineClaimById.get(claim.id);
      if (!before || !same(before, claim)) {
        upsertClaim.run(
          claim.id, claim.itemId, claim.claimantName, claim.passed ? 1 : 0, claim.status,
          claim.method ?? null, claim.evidence ?? null, claim.applicantId ?? null,
          claim.finderId ?? null, claim.failures ?? 0, claim.score ?? null,
          claim.round ? JSON.stringify(claim.round) : null, claim.note ?? null,
          claim.claimantConfirmed ? 1 : 0, claim.finderConfirmed ? 1 : 0,
          claim.resolvedAt ?? null, claim.createdAt, claim.updatedAt,
        );
      }
      if (claim.resolvedAt && claim.finderId && (!before || !same(before, claim))) {
        insertLedger.run(claim.finderId, claim.id, claim.itemId, 10, "handoff_completed", claim.resolvedAt);
      }
    }

    const baselineTaskById = new Map((baseline.agentTasks ?? []).map((task) => [task.id, task]));
    const nextTaskIds = new Set((database.agentTasks ?? []).map((task) => task.id));
    const existingTaskSeqs = new Map(
      (this.db.prepare("SELECT id, seq FROM agent_tasks").all() as Array<{ id: string; seq: number }>)
        .map((row) => [row.id, Number(row.seq)]),
    );
    const deleteTask = this.db.prepare("DELETE FROM agent_tasks WHERE id = ?");
    for (const task of baseline.agentTasks ?? []) {
      if (!nextTaskIds.has(task.id)) deleteTask.run(task.id);
    }
    const upsertTask = this.db.prepare(`
      INSERT INTO agent_tasks (id, session_id, intent, details_json, clues_json, embedding_json, initial_json, updates_json, seq)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        session_id = excluded.session_id, intent = excluded.intent, details_json = excluded.details_json,
        clues_json = excluded.clues_json, embedding_json = excluded.embedding_json,
        initial_json = excluded.initial_json, updates_json = excluded.updates_json, seq = excluded.seq
    `);
    (database.agentTasks ?? []).forEach((task, seq) => {
      const before = baselineTaskById.get(task.id);
      if (before && same(before, task) && existingTaskSeqs.get(task.id) === seq) return;
      upsertTask.run(
        task.id, task.session ?? null, task.intent ?? "lost",
        JSON.stringify(task.details), JSON.stringify(task.clues),
        hasEmbedding(task.embedding) ? JSON.stringify(task.embedding) : null,
        JSON.stringify(task.initial ?? []), JSON.stringify(task.updates ?? []),
        seq,
      );
    });

    const photoKey = (photo: { id: string; session?: string; session_id?: string }) =>
      `${photo.id}\u0000${"session" in photo ? photo.session : photo.session_id}`;
    const photoStatement = this.db.prepare("SELECT id, session_id FROM agent_photo_drafts").all() as Array<{ id: string; session_id: string }>;
    const nextPhotoKeys = new Set((database.agentPhotoDrafts ?? []).map(photoKey));
    const deletePhoto = this.db.prepare("DELETE FROM agent_photo_drafts WHERE id = ? AND session_id = ?");
    for (const row of photoStatement) {
      if (!nextPhotoKeys.has(photoKey({ id: row.id, session_id: row.session_id }))) deletePhoto.run(row.id, row.session_id);
    }
    const baselinePhotos = new Map((baseline.agentPhotoDrafts ?? []).map((photo) => [photoKey(photo), photo]));
    const upsertPhoto = this.db.prepare(`
      INSERT OR REPLACE INTO agent_photo_drafts (id, session_id, embedding_json, expires_at) VALUES (?, ?, ?, ?)
    `);
    for (const photo of database.agentPhotoDrafts ?? []) {
      const before = baselinePhotos.get(photoKey(photo));
      if (before && same(before, photo)) continue;
      upsertPhoto.run(photo.id, photo.session, JSON.stringify(photo.embedding), photo.expiresAt);
    }

    const baselineNoticeById = new Map((baseline.claimNotices ?? []).map((entry) => [entry.id, entry]));
    const nextNoticeIds = new Set((database.claimNotices ?? []).map((entry) => entry.id));
    const existingNoticeSeqs = new Map(
      (this.db.prepare("SELECT id, seq FROM claim_notices").all() as Array<{ id: string; seq: number }>)
        .map((row) => [row.id, Number(row.seq)]),
    );
    const deleteNotice = this.db.prepare("DELETE FROM claim_notices WHERE id = ?");
    for (const entry of baseline.claimNotices ?? []) {
      if (!nextNoticeIds.has(entry.id)) deleteNotice.run(entry.id);
    }
    const upsertNotice = this.db.prepare(`
      INSERT INTO claim_notices (id, recipient, item_id, title, text, created_at, seq)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        recipient = excluded.recipient, item_id = excluded.item_id, title = excluded.title,
        text = excluded.text, created_at = excluded.created_at, seq = excluded.seq
    `);
    (database.claimNotices ?? []).forEach((entry, seq) => {
      const before = baselineNoticeById.get(entry.id);
      if (before && same(before, entry) && existingNoticeSeqs.get(entry.id) === seq) return;
      upsertNotice.run(entry.id, entry.recipient, entry.itemId, entry.title, entry.text, entry.createdAt, seq);
    });
  }

  public getActorLedgerPoints(actorId: string): number {
    const row = this.db.prepare(
      "SELECT COALESCE(SUM(delta), 0) AS total FROM point_ledger WHERE actor_id = ?",
    ).get(actorId) as { total: number };
    return Number(row?.total ?? 0);
  }

  public appendAuditLog(input: AuditLogInput): AuditLogRecord {
    const createdAt = new Date().toISOString();
    const res = this.db.prepare(`
      INSERT INTO audit_logs (request_id, actor_id, actor_role, action, resource_type, resource_id, outcome, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.requestId, input.actorId, input.actorRole, input.action,
      input.resourceType, input.resourceId, input.outcome,
      JSON.stringify(input.metadata ?? {}), createdAt,
    );
    return { id: Number(res.lastInsertRowid), ...input, createdAt };
  }

  public listAuditLogs(limit = 30): AuditLogRecord[] {
    const rows = this.db.prepare(
      "SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?",
    ).all(Math.max(1, Math.min(limit, 100))) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: Number(row.id),
      requestId: String(row.request_id),
      actorId: String(row.actor_id),
      actorRole: String(row.actor_role),
      action: String(row.action),
      resourceType: String(row.resource_type),
      resourceId: String(row.resource_id),
      outcome: row.outcome as AuditLogRecord["outcome"],
      metadata: JSON.parse(String(row.metadata_json ?? "{}")),
      createdAt: String(row.created_at),
    }));
  }

  public reserveIdempotency(
    scope: string,
    keyHash: string,
    payloadHash: string,
    leaseMs = 30_000,
  ): IdempotencyReserveResult {
    const now = Date.now();
    const ownerToken = randomUUID();
    return this.inTransaction(() => {
      this.db.prepare("DELETE FROM idempotency_keys WHERE expires_at <= ?").run(now);
      const row = this.db.prepare(
        "SELECT * FROM idempotency_keys WHERE scope = ? AND key_hash = ?",
      ).get(scope, keyHash) as Record<string, unknown> | undefined;
      if (row) {
        if (String(row.payload_hash) !== payloadHash) return { state: "conflict" };
        const statusCode = Number(row.status_code);
        if (statusCode === 0) return { state: "in_progress" };
        return {
          state: "completed",
          record: {
            scope: String(row.scope),
            keyHash: String(row.key_hash),
            payloadHash: String(row.payload_hash),
            statusCode,
            responseJson: String(row.response_json),
            expiresAt: Number(row.expires_at),
          },
        };
      }
      this.db.prepare(`
        INSERT INTO idempotency_keys (scope, key_hash, payload_hash, status_code, response_json, created_at, expires_at, owner_token)
        VALUES (?, ?, ?, 0, '', ?, ?, ?)
      `).run(scope, keyHash, payloadHash, new Date(now).toISOString(), now + leaseMs, ownerToken);
      return { state: "acquired", ownerToken };
    });
  }

  public lookupIdempotency(scope: string, keyHash: string): IdempotencyRecord | undefined {
    const now = Date.now();
    const row = this.db.prepare(
      "SELECT * FROM idempotency_keys WHERE scope = ? AND key_hash = ? AND expires_at > ?",
    ).get(scope, keyHash, now) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      scope: String(row.scope),
      keyHash: String(row.key_hash),
      payloadHash: String(row.payload_hash),
      statusCode: Number(row.status_code),
      responseJson: String(row.response_json),
      expiresAt: Number(row.expires_at),
      ownerToken: row.owner_token ? String(row.owner_token) : undefined,
    };
  }

  public saveIdempotencyIfOwnedLocked(record: IdempotencyRecord, ownerToken: string): boolean {
    const now = Date.now();
    // Fencing check: only commit if this caller STILL holds an unexpired in-progress reservation!
    const res = this.db.prepare(`
      UPDATE idempotency_keys
      SET status_code = ?, response_json = ?, expires_at = ?, owner_token = NULL
      WHERE scope = ? AND key_hash = ? AND status_code = 0 AND owner_token = ? AND expires_at > ?
    `).run(
      record.statusCode, record.responseJson, record.expiresAt,
      record.scope, record.keyHash, ownerToken, now,
    );
    return Number(res.changes) === 1;
  }

  public saveIdempotencyIfOwned(record: IdempotencyRecord, ownerToken: string): boolean {
    return this.inTransaction(() => this.saveIdempotencyIfOwnedLocked(record, ownerToken));
  }

  public saveIdempotency(record: IdempotencyRecord): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO idempotency_keys (scope, key_hash, payload_hash, status_code, response_json, created_at, expires_at, owner_token)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
    `).run(
      record.scope, record.keyHash, record.payloadHash, record.statusCode,
      record.responseJson, new Date().toISOString(), record.expiresAt,
    );
  }

  public releaseIdempotency(scope: string, keyHash: string, ownerToken?: string): void {
    if (ownerToken) {
      this.db.prepare(
        "DELETE FROM idempotency_keys WHERE scope = ? AND key_hash = ? AND status_code = 0 AND owner_token = ?",
      ).run(scope, keyHash, ownerToken);
      return;
    }
    this.db.prepare(
      "DELETE FROM idempotency_keys WHERE scope = ? AND key_hash = ? AND status_code = 0",
    ).run(scope, keyHash);
  }

  public enqueueJobLocked(job: { id: string; kind: string; dedupeKey?: string; payload: Record<string, unknown>; maxAttempts?: number; delayMs?: number }): boolean {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const res = this.db.prepare(`
      INSERT OR IGNORE INTO background_jobs (id, kind, dedupe_key, payload_json, status, attempts, max_attempts, run_after, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?)
    `).run(
      job.id, job.kind, job.dedupeKey ?? null, JSON.stringify(job.payload),
      job.maxAttempts ?? 3, now + (job.delayMs ?? 0), nowIso, nowIso,
    );
    return Number(res.changes) > 0;
  }

  public enqueueJob(job: { id: string; kind: string; dedupeKey?: string; payload: Record<string, unknown>; maxAttempts?: number; delayMs?: number }): boolean {
    return this.enqueueJobLocked(job);
  }

  public completeEmbeddingBackfillIfOwned(input: {
    jobId: string;
    claimToken?: string;
    itemId: string;
    expectedContentFingerprint?: string;
    vector: number[];
  }): "completed" | "already_embedded" | "stale_lease" | "requeued_stale_content" {
    if (!input.claimToken || !hasEmbedding(input.vector)) return "stale_lease";
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    return this.inTransaction(() => {
      // 1. Fencing check: verify caller STILL holds an unexpired running claim for this job.
      const job = this.db.prepare(`
        SELECT attempts, max_attempts FROM background_jobs
        WHERE id = ? AND status = 'running' AND claim_token = ? AND lease_until > ?
      `).get(input.jobId, input.claimToken, now) as { attempts: number; max_attempts: number } | undefined;
      if (!job) return "stale_lease";

      // 2. Inspect item's current vector & content fingerprint (decoupled from status-only updated_at changes!).
      const itemRow = this.db.prepare(
        "SELECT title, color, tags_json, description, image_url, embedding_json FROM items WHERE id = ?",
      ).get(input.itemId) as
        | {
            title: string;
            color: string;
            tags_json: string;
            description: string;
            image_url: string | null;
            embedding_json: string | null;
          }
        | undefined;

      if (itemRow) {
        // Guard A: Never overwrite a valid vector already written by another operation or worker.
        if (typeof itemRow.embedding_json === "string") {
          try {
            if (hasEmbedding(JSON.parse(itemRow.embedding_json))) {
              this.db.prepare(`
                UPDATE background_jobs
                SET status = 'completed', last_error = 'skipped_already_embedded', worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
                WHERE id = ? AND status = 'running' AND claim_token = ?
              `).run(nowIso, input.jobId, input.claimToken);
              return "already_embedded";
            }
          } catch {
            // Corrupt JSON vector can be safely overwritten below.
          }
        }

        // Guard B: Verify embedding content fingerprint (title/color/tags/description/imageUrl) — status changes are allowed!
        const currentFingerprint = itemEmbeddingFingerprint({
          title: itemRow.title,
          color: itemRow.color ?? "",
          tags: JSON.parse(itemRow.tags_json ?? "[]") as string[],
          description: itemRow.description,
          imageUrl: itemRow.image_url ?? undefined,
        });
        if (input.expectedContentFingerprint && currentFingerprint !== input.expectedContentFingerprint) {
          // Content actually changed while computing vector: do NOT write stale vector; requeue with latest fingerprint!
          const nextPayload = JSON.stringify({ itemId: input.itemId, contentFingerprint: currentFingerprint });
          if (Number(job.attempts) < Number(job.max_attempts)) {
            this.db.prepare(`
              UPDATE background_jobs
              SET status = 'pending', payload_json = ?, run_after = ?, last_error = 'requeued_content_changed',
                  worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
              WHERE id = ? AND status = 'running' AND claim_token = ?
            `).run(nextPayload, now, nowIso, input.jobId, input.claimToken);
          } else {
            this.db.prepare(`
              UPDATE background_jobs
              SET status = 'failed', payload_json = ?, last_error = 'content_changed_max_attempts',
                  worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
              WHERE id = ? AND status = 'running' AND claim_token = ?
            `).run(nextPayload, nowIso, input.jobId, input.claimToken);
          }
          return "requeued_stale_content";
        }

        // Guard A already verified inside this BEGIN IMMEDIATE transaction that no valid 768-dim vector exists
        // (either NULL or corrupt/wrong-dimension), so we can safely write or repair embedding_json here.
        this.db.prepare(`
          UPDATE items
          SET embedding_json = ?, embedding_model = ?, embedding_dim = ?, embedding_updated_at = ?
          WHERE id = ?
        `).run(
          JSON.stringify(input.vector), EMBEDDING_MODEL_NAME, EMBEDDING_DIMENSION, nowIso, input.itemId,
        );
      }

      // 3. Complete the job in the EXACT SAME BEGIN IMMEDIATE transaction as the vector update!
      const res = this.db.prepare(`
        UPDATE background_jobs
        SET status = 'completed', last_error = NULL, worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
        WHERE id = ? AND status = 'running' AND claim_token = ?
      `).run(nowIso, input.jobId, input.claimToken);
      return Number(res.changes) === 1 ? "completed" : "stale_lease";
    });
  }

  private reclaimStaleJobsLocked(now: number): number {
    const runningRows = this.db.prepare(`
      SELECT id, attempts, max_attempts, worker_pid, worker_id, lease_until
      FROM background_jobs
      WHERE status = 'running'
    `).all() as Array<{
      id: string;
      attempts: number;
      max_attempts: number;
      worker_pid: number | null;
      worker_id: string | null;
      lease_until: number | null;
    }>;

    const nowIso = new Date(now).toISOString();
    let recovered = 0;
    const toPending = this.db.prepare(`
      UPDATE background_jobs
      SET status = 'pending', run_after = ?, worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL,
          last_error = 'recovered_interrupted_worker', updated_at = ?
      WHERE id = ?
    `);
    const toFailed = this.db.prepare(`
      UPDATE background_jobs
      SET status = 'failed', worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL,
          last_error = 'interrupted_max_attempts_exceeded', updated_at = ?
      WHERE id = ?
    `);

    for (const row of runningRows) {
      const leaseExpired = row.lease_until === null || row.lease_until <= now;
      const sameProcessClosed = row.worker_pid === process.pid
        && typeof row.worker_id === "string"
        && !activeEngineIds.has(row.worker_id);
      const otherProcessDead = typeof row.worker_pid === "number"
        && row.worker_pid !== process.pid
        && !isPidAlive(row.worker_pid);

      if (!leaseExpired && !sameProcessClosed && !otherProcessDead) continue;

      if (Number(row.attempts) < Number(row.max_attempts)) {
        toPending.run(now, nowIso, row.id);
      } else {
        toFailed.run(nowIso, row.id);
      }
      recovered += 1;
    }
    return recovered;
  }

  public reclaimStaleJobs(): number {
    return this.inTransaction(() => this.reclaimStaleJobsLocked(Date.now()));
  }

  public claimDueJobs(limit = 5, leaseMs = DEFAULT_JOB_LEASE_MS): BackgroundJobRecord[] {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const leaseUntil = now + leaseMs;
    return this.inTransaction(() => {
      // Automatically recover interrupted or lease-expired running jobs before claiming due work.
      this.reclaimStaleJobsLocked(now);
      const rows = this.db.prepare(`
        SELECT * FROM background_jobs
        WHERE status = 'pending' AND run_after <= ?
        ORDER BY run_after ASC LIMIT ?
      `).all(now, limit) as Array<Record<string, unknown>>;
      const update = this.db.prepare(`
        UPDATE background_jobs
        SET status = 'running', attempts = attempts + 1, worker_pid = ?, worker_id = ?, lease_until = ?, claim_token = ?, updated_at = ?
        WHERE id = ?
      `);
      return rows.map((row) => {
        const id = String(row.id);
        const claimToken = randomUUID();
        update.run(process.pid, this.engineId, leaseUntil, claimToken, nowIso, id);
        return {
          id,
          kind: String(row.kind),
          dedupeKey: row.dedupe_key ? String(row.dedupe_key) : undefined,
          payload: JSON.parse(String(row.payload_json ?? "{}")),
          status: "running",
          attempts: Number(row.attempts) + 1,
          maxAttempts: Number(row.max_attempts),
          claimToken,
          lastError: row.last_error ? String(row.last_error) : undefined,
          runAfter: Number(row.run_after),
          createdAt: String(row.created_at),
          updatedAt: nowIso,
        };
      });
    });
  }

  public completeJob(id: string, claimToken?: string): boolean {
    if (!claimToken) return false;
    const res = this.db.prepare(`
      UPDATE background_jobs
      SET status = 'completed', last_error = NULL, worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
      WHERE id = ? AND status = 'running' AND claim_token = ?
    `).run(new Date().toISOString(), id, claimToken);
    return Number(res.changes) === 1;
  }

  public failJob(id: string, errorMessage: string, retryDelayMs?: number, claimToken?: string): "requeued" | "failed" | "stale" {
    if (!claimToken) return "stale";
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    return this.inTransaction(() => {
      const row = this.db.prepare(
        "SELECT attempts, max_attempts FROM background_jobs WHERE id = ? AND status = 'running' AND claim_token = ?",
      ).get(id, claimToken) as { attempts: number; max_attempts: number } | undefined;
      if (!row) return "stale";
      if (row.attempts < row.max_attempts) {
        const backoff = retryDelayMs ?? Math.min(60_000, 1500 * 2 ** (row.attempts - 1));
        this.db.prepare(`
          UPDATE background_jobs
          SET status = 'pending', last_error = ?, run_after = ?, worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
          WHERE id = ? AND status = 'running' AND claim_token = ?
        `).run(errorMessage.slice(0, 300), now + backoff, nowIso, id, claimToken);
        return "requeued";
      }
      this.db.prepare(`
        UPDATE background_jobs
        SET status = 'failed', last_error = ?, worker_pid = NULL, worker_id = NULL, lease_until = NULL, claim_token = NULL, updated_at = ?
        WHERE id = ? AND status = 'running' AND claim_token = ?
      `).run(errorMessage.slice(0, 300), nowIso, id, claimToken);
      return "failed";
    });
  }

  public nextPendingRunAfter(): number | undefined {
    this.reclaimStaleJobs();
    const row = this.db.prepare(
      "SELECT MIN(run_after) AS next_run FROM background_jobs WHERE status = 'pending'",
    ).get() as { next_run?: number | null } | undefined;
    return typeof row?.next_run === "number" ? row.next_run : undefined;
  }

  public jobSummary(): { pending: number; running: number; completed: number; failed: number } {
    this.reclaimStaleJobs();
    const rows = this.db.prepare(
      "SELECT status, COUNT(*) AS count FROM background_jobs GROUP BY status",
    ).all() as Array<{ status: string; count: number }>;
    const summary = { pending: 0, running: 0, completed: 0, failed: 0 };
    for (const row of rows) {
      if (row.status in summary) summary[row.status as keyof typeof summary] = Number(row.count);
    }
    return summary;
  }

  public tableCounts(): Record<string, number> {
    const tables = ["items", "claims", "point_ledger", "agent_tasks", "claim_notices", "background_jobs", "audit_logs"] as const;
    const counts: Record<string, number> = {};
    for (const table of tables) {
      const row = this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
      counts[table] = Number(row.count);
    }
    return counts;
  }

  public close(): void {
    activeEngineIds.delete(this.engineId);
    this.db.close();
  }
}
