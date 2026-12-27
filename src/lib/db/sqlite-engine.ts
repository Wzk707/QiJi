import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { CampusPlaceId, ItemCategory, StoredItem } from "@/types/api";
import type { BikeMessage, BikeProfile, BorrowRecord, ParkingViolation, SharedBike, SharedBikeStatus, SharedBikeType, ViolationType, ZombieBike, ZombieStage } from "@/types/bike";
import type { AgentPhotoDraft, StoredAgentTask } from "@/lib/ai/agent-tasks";
import type { ClaimNotice } from "@/types/claim";
import { hasEmbedding } from "@/lib/ai/embedding-vector.mjs";
import { itemEmbeddingFingerprint } from "@/lib/ai/embedding";
import { migrateLegacyActorId, migrateLegacySessionId } from "@/lib/domain/actor-key";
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
  private snapshotCache?: { dataVersion: number; snapshot: Database };
  private readonly statements = new Map<string, SqliteStatement>();

  private stmt(sql: string): SqliteStatement {
    let statement = this.statements.get(sql);
    if (!statement) {
      statement = this.db.prepare(sql);
      this.statements.set(sql, statement);
    }
    return statement;
  }

  private dataVersion(): number | undefined {
    try {
      const row = this.db.prepare("PRAGMA data_version;").get() as { data_version?: number } | undefined;
      const value = Number(row?.data_version);
      return Number.isFinite(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }

  private invalidateSnapshotCache() {
    this.snapshotCache = undefined;
  }

  constructor(filePath: string) {
    const mod = loadNodeSqlite();
    if (!mod) throw new Error("node:sqlite is unavailable in this Node.js runtime");
    if (filePath !== ":memory:") {
      mkdirSync(dirname(filePath), { recursive: true });
    }
    this.engineId = randomUUID();
    this.filePath = filePath;
    this.db = new mod.DatabaseSync(filePath);
    // Set busy_timeout FIRST so concurrent processes opening the DB never fail on WAL mode switch or migrations.
    this.db.exec("PRAGMA busy_timeout = 5000;");
    let modeRow: { journal_mode?: string } | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        modeRow = this.db.prepare("PRAGMA journal_mode = WAL;").get() as { journal_mode?: string } | undefined;
        break;
      } catch (err) {
        if (attempt === 4) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (attempt + 1));
      }
    }
    this.journalMode = String(modeRow?.journal_mode ?? "wal");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.applyMigrations();
    activeEngineIds.add(this.engineId);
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
    const pending = SQLITE_MIGRATIONS.filter((migration) => !applied.has(migration.version));
    if (pending.length > 0 && applied.size > 0) {
      const check = this.integrityCheck();
      if (check !== "ok") {
        throw new Error(`SQLite pre-migration integrity check failed: ${check}`);
      }
    }
    const insertMigration = this.db.prepare(
      "INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
    );
    for (const migration of pending) {
      this.inTransaction(() => {
        const exists = this.db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(migration.version);
        if (exists) return;
        if (migration.version === 7) {
          this.applyMigrationV7Locked();
        } else if (migration.version === 8) {
          this.migrateLegacySessionActorsLocked();
        } else {
          this.db.exec(migration.sql);
        }
        insertMigration.run(migration.version, migration.name, new Date().toISOString());
      });
    }
  }

  private applyMigrationV7Locked() {
    const oldRows = this.db.prepare("SELECT id FROM parking_violations").all() as Array<{ id: string }>;
    const oldIds = new Set(oldRows.map((row) => String(row.id)));

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS parking_violations_v7 (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        campus_place_id TEXT,
        location_label TEXT NOT NULL,
        violation_type TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'notified', 'resolved')),
        linked_bike_id TEXT,
        notified_at TEXT,
        resolution_note TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      INSERT INTO parking_violations_v7 (
        id, reporter_id, campus_place_id, location_label, violation_type, description, image_url, status, created_at, resolved_at
      )
      SELECT id, reporter_id, campus_place_id, location_label, violation_type, description, image_url, status, created_at, resolved_at
      FROM parking_violations;
    `);

    const newRows = this.db.prepare("SELECT id FROM parking_violations_v7").all() as Array<{ id: string }>;
    const newIds = new Set(newRows.map((row) => String(row.id)));
    if (newIds.size !== oldIds.size || [...oldIds].some((id) => !newIds.has(id))) {
      throw new Error(`Migration v7 row verification failed: expected ${oldIds.size}, got ${newIds.size}`);
    }

    this.db.exec(`
      DROP TABLE parking_violations;
      ALTER TABLE parking_violations_v7 RENAME TO parking_violations;
      CREATE INDEX IF NOT EXISTS idx_violations_status_created ON parking_violations(status, created_at DESC);

      CREATE TABLE IF NOT EXISTS zombie_bikes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        campus_place_id TEXT,
        location_label TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        stage TEXT NOT NULL CHECK (stage IN ('reported', 'public_notice', 'impounded', 'cleared')),
        notice_until TEXT,
        reporter_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_zombie_bikes_stage ON zombie_bikes(stage, updated_at DESC);
    `);
  }

  private migrateLegacySessionActorsLocked() {
    const actorCols: Array<{ table: string; pk: string; col: string }> = [
      { table: "items", pk: "id", col: "owner_id" },
      { table: "claims", pk: "id", col: "applicant_id" },
      { table: "claims", pk: "id", col: "finder_id" },
      { table: "claim_notices", pk: "id", col: "recipient" },
      { table: "point_ledger", pk: "id", col: "actor_id" },
      { table: "audit_logs", pk: "id", col: "actor_id" },
      { table: "bikes", pk: "id", col: "owner_id" },
      { table: "parking_violations", pk: "id", col: "reporter_id" },
      { table: "zombie_bikes", pk: "id", col: "reporter_id" },
      { table: "shared_bikes", pk: "id", col: "current_borrower_id" },
      { table: "borrow_records", pk: "id", col: "borrower_id" },
    ];
    for (const { table, pk, col } of actorCols) {
      const rows = this.db.prepare(`SELECT ${pk} AS pk, ${col} AS val FROM ${table} WHERE ${col} IS NOT NULL`).all() as Array<{ pk: string | number; val: string }>;
      const update = this.db.prepare(`UPDATE ${table} SET ${col} = ? WHERE ${pk} = ?`);
      for (const row of rows) {
        const next = migrateLegacyActorId(row.val);
        if (next && next !== row.val) update.run(next, row.pk);
      }
    }

    const taskRows = this.db.prepare("SELECT id, session_id FROM agent_tasks WHERE session_id IS NOT NULL").all() as Array<{ id: string; session_id: string }>;
    const updateTask = this.db.prepare("UPDATE agent_tasks SET session_id = ? WHERE id = ?");
    for (const row of taskRows) {
      const next = migrateLegacySessionId(row.session_id);
      if (next && next !== row.session_id) updateTask.run(next, row.id);
    }

    const draftRows = this.db.prepare("SELECT id, session_id FROM agent_photo_drafts").all() as Array<{ id: string; session_id: string }>;
    const updateDraft = this.db.prepare("UPDATE OR REPLACE agent_photo_drafts SET session_id = ? WHERE id = ? AND session_id = ?");
    for (const row of draftRows) {
      const next = migrateLegacySessionId(row.session_id);
      if (next && next !== row.session_id) updateDraft.run(next, row.id, row.session_id);
    }
  }

  public inTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      // Any transaction may have touched snapshot tables (directly or via the snapshot writer);
      // drop the cache so the next read reloads normalized rows in database order.
      this.invalidateSnapshotCache();
      return result;
    } catch (error) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // Ignore secondary rollback error.
      }
      this.invalidateSnapshotCache();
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

  /**
   * Returns an isolated copy of the full database snapshot.
   * The parsed snapshot is cached and reused while the on-disk data_version is unchanged; any
   * local transaction commit/rollback (and cross-connection write) drops the cache. Avoids a full
   * table scan + JSON parse on every read request.
   */
  public readSnapshot(): Database {
    const dataVersion = this.dataVersion();
    const cached = this.snapshotCache;
    if (cached && dataVersion !== undefined && cached.dataVersion === dataVersion) {
      return structuredClone(cached.snapshot);
    }
    const snapshot = this.loadSnapshotFromDb();
    if (dataVersion !== undefined) {
      this.snapshotCache = { dataVersion, snapshot };
    } else {
      this.invalidateSnapshotCache();
    }
    return structuredClone(snapshot);
  }

  private loadSnapshotFromDb(): Database {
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
      review: typeof row.review_json === "string" ? JSON.parse(row.review_json) as StoredClaim["review"] : undefined,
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

    const bikeRows = this.db.prepare("SELECT * FROM bikes ORDER BY created_at DESC").all() as Array<Record<string, unknown>>;
    const bikes: BikeProfile[] = bikeRows.map((row) => ({
      id: String(row.id),
      ownerId: String(row.owner_id),
      brand: String(row.brand),
      vehicleType: String(row.vehicle_type) as ItemCategory,
      color: String(row.color),
      imageUrl: row.image_url ? String(row.image_url) : undefined,
      sceneVector: row.scene_vector ? JSON.parse(String(row.scene_vector)) : undefined,
      frameNumber: String(row.frame_number),
      parkingZoneId: row.parking_zone_id ? (String(row.parking_zone_id) as CampusPlaceId) : undefined,
      parkingZoneLabel: row.parking_zone_label ? String(row.parking_zone_label) : undefined,
      messages: JSON.parse(String(row.messages_json ?? "[]")) as BikeMessage[],
      createdAt: String(row.created_at),
    }));

    const violationRows = this.db.prepare("SELECT * FROM parking_violations ORDER BY created_at DESC").all() as Array<Record<string, unknown>>;
    const sharedBikeRows = this.db.prepare("SELECT * FROM shared_bikes ORDER BY code ASC").all() as Array<Record<string, unknown>>;
    const sharedBikes: SharedBike[] = sharedBikeRows.map((row) => ({
      id: String(row.id),
      code: String(row.code),
      label: String(row.label),
      vehicleType: String(row.vehicle_type) as SharedBikeType,
      color: String(row.color),
      parkingZoneId: String(row.parking_zone_id) as CampusPlaceId,
      parkingZoneLabel: String(row.parking_zone_label),
      status: String(row.status) as SharedBikeStatus,
      currentBorrowerId: row.current_borrower_id ? String(row.current_borrower_id) : undefined,
      borrowedAt: row.borrowed_at ? String(row.borrowed_at) : undefined,
    }));

    const borrowRows = this.db.prepare("SELECT * FROM borrow_records ORDER BY borrowed_at DESC").all() as Array<Record<string, unknown>>;
    const borrowRecords: BorrowRecord[] = borrowRows.map((row) => ({
      id: String(row.id),
      bikeId: String(row.bike_id),
      bikeCode: String(row.bike_code),
      bikeLabel: String(row.bike_label),
      vehicleType: String(row.vehicle_type) as SharedBikeType,
      borrowerId: String(row.borrower_id),
      fromZoneId: String(row.from_zone_id) as CampusPlaceId,
      fromZoneLabel: String(row.from_zone_label),
      toZoneId: row.to_zone_id ? (String(row.to_zone_id) as CampusPlaceId) : undefined,
      toZoneLabel: row.to_zone_label ? String(row.to_zone_label) : undefined,
      borrowedAt: String(row.borrowed_at),
      returnedAt: row.returned_at ? String(row.returned_at) : undefined,
      status: String(row.status) as BorrowRecord["status"],
    }));
    const violations: ParkingViolation[] = violationRows.map((row) => ({
      id: String(row.id),
      reporterId: String(row.reporter_id),
      ...(row.evidence_json ? JSON.parse(String(row.evidence_json)) : {}),
      campusPlaceId: row.campus_place_id ? (String(row.campus_place_id) as CampusPlaceId) : undefined,
      locationLabel: String(row.location_label),
      violationType: String(row.violation_type) as ViolationType,
      description: row.description ? String(row.description) : undefined,
      imageUrl: row.image_url ? String(row.image_url) : undefined,
      status: row.status === "resolved" ? "resolved" : row.status === "notified" ? "notified" : "pending",
      linkedBikeId: row.linked_bike_id ? String(row.linked_bike_id) : undefined,
      notifiedAt: row.notified_at ? String(row.notified_at) : undefined,
      resolutionNote: row.resolution_note ? String(row.resolution_note) : undefined,
      createdAt: String(row.created_at),
      resolvedAt: row.resolved_at ? String(row.resolved_at) : undefined,
    }));

    const zombieRows = this.db.prepare("SELECT * FROM zombie_bikes ORDER BY updated_at DESC").all() as Array<Record<string, unknown>>;
    const zombies: ZombieBike[] = zombieRows.map((row) => ({
      earlyTransfer: row.early_transfer_json ? JSON.parse(String(row.early_transfer_json)) : undefined,
      id: String(row.id),
      title: String(row.title),
      campusPlaceId: row.campus_place_id ? (String(row.campus_place_id) as CampusPlaceId) : undefined,
      locationLabel: String(row.location_label),
      description: row.description ? String(row.description) : undefined,
      imageUrl: row.image_url ? String(row.image_url) : undefined,
      stage: String(row.stage) as ZombieStage,
      noticeUntil: row.notice_until ? String(row.notice_until) : undefined,
      reporterId: String(row.reporter_id),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));

    const relocations = this.db.prepare("SELECT payload FROM relocations ORDER BY moved_at DESC").all()
      .map(row => JSON.parse(String((row as {payload:string}).payload)));
    return { version: 1, relocations, items, claims, agentTasks, agentPhotoDrafts, claimNotices, bikes, violations, zombies, sharedBikes, borrowRecords };
  }

  public writeSnapshot(database: Database): void {
    this.inTransaction(() => {
      this.writeSnapshotLocked(database);
    });
  }

  private snapshotBaseline(): Database {
    const dataVersion = this.dataVersion();
    const cached = this.snapshotCache;
    if (cached && dataVersion !== undefined && cached.dataVersion === dataVersion) {
      return cached.snapshot;
    }
    return this.loadSnapshotFromDb();
  }

  /**
   * Persists the snapshot incrementally: only rows that were inserted, deleted or changed compared
   * with the current database state are written. Replaces the previous DELETE-all + INSERT-all
   * rewrite for every table (which rewrote the whole database on each mutation).
   */
  public writeSnapshotLocked(database: Database): void {
    const baseline = this.snapshotBaseline();
    const nowIso = new Date().toISOString();

    function syncRows<T>(
      existingRows: T[] | undefined,
      nextRows: T[],
      keyOf: (row: T) => string,
      upsert: (row: T, index: number) => void,
      remove: (key: string) => void,
      ordered = false,
    ) {
      const existing = new Map<string, { row: T; index: number }>();
      (existingRows ?? []).forEach((row, index) => existing.set(keyOf(row), { row, index }));
      const next = new Map<string, { row: T; index: number }>();
      nextRows.forEach((row, index) => next.set(keyOf(row), { row, index }));
      for (const key of existing.keys()) {
        if (!next.has(key)) remove(key);
      }
      for (const [key, entry] of next) {
        const previous = existing.get(key);
        const sameContent = Boolean(previous) && JSON.stringify(previous!.row) === JSON.stringify(entry.row);
        // Positional tables (seq column) must also be rewritten when their array index shifted.
        const samePosition = !ordered || (previous !== undefined && previous.index === entry.index);
        if (!sameContent || !samePosition) upsert(entry.row, entry.index);
      }
    }

    // ---- items / claims ----
    const nextItemIds = new Set(database.items.map(({ item }) => item.id));
    let upsertItem: SqliteStatement | undefined;
    syncRows(
      baseline.items,
      database.items,
      (record) => record.item.id,
      (record) => {
        upsertItem ??= this.stmt(`
          INSERT INTO items (
            id, type, title, category, location, campus_place_id, location_detail, color, tags_json,
            description, image_url, status, is_demo, can_verify, occurred_at, created_at, updated_at,
            owner_id, secret_hint, private_place, private_time, contact_info, has_reported_time,
            first_matched_at, embedding_json, embedding_model, embedding_dim, embedding_updated_at
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?
          )
          ON CONFLICT(id) DO UPDATE SET
            type = excluded.type,
            title = excluded.title,
            category = excluded.category,
            location = excluded.location,
            campus_place_id = excluded.campus_place_id,
            location_detail = excluded.location_detail,
            color = excluded.color,
            tags_json = excluded.tags_json,
            description = excluded.description,
            image_url = excluded.image_url,
            status = excluded.status,
            is_demo = excluded.is_demo,
            can_verify = excluded.can_verify,
            occurred_at = excluded.occurred_at,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            owner_id = excluded.owner_id,
            secret_hint = excluded.secret_hint,
            private_place = excluded.private_place,
            private_time = excluded.private_time,
            contact_info = excluded.contact_info,
            has_reported_time = excluded.has_reported_time,
            first_matched_at = excluded.first_matched_at,
            embedding_json = excluded.embedding_json,
            embedding_model = excluded.embedding_model,
            embedding_dim = excluded.embedding_dim,
            embedding_updated_at = COALESCE(items.embedding_updated_at, excluded.embedding_updated_at)
        `);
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
      },
      (id) => {
        this.stmt("DELETE FROM items WHERE id = ?").run(id);
      },
    );

    const nextClaims = database.claims.filter((claim) => nextItemIds.has(claim.itemId));
    let upsertClaim: SqliteStatement | undefined;
    syncRows(
      baseline.claims,
      nextClaims,
      (claim) => claim.id,
      (claim) => {
        upsertClaim ??= this.stmt(`
          INSERT INTO claims (
            id, item_id, claimant_name, passed, status, method, evidence,
            applicant_id, finder_id, failures, score, round_json, note,
            claimant_confirmed, finder_confirmed, resolved_at, created_at, updated_at, review_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            claimant_name = excluded.claimant_name,
            passed = excluded.passed,
            status = excluded.status,
            method = excluded.method,
            evidence = excluded.evidence,
            applicant_id = excluded.applicant_id,
            finder_id = excluded.finder_id,
            failures = excluded.failures,
            score = excluded.score,
            round_json = excluded.round_json,
            note = excluded.note,
            claimant_confirmed = excluded.claimant_confirmed,
            finder_confirmed = excluded.finder_confirmed,
            resolved_at = excluded.resolved_at,
            review_json = excluded.review_json,
            updated_at = excluded.updated_at,
            item_id = excluded.item_id,
            created_at = excluded.created_at
        `);
        upsertClaim.run(
          claim.id, claim.itemId, claim.claimantName, claim.passed ? 1 : 0, claim.status,
          claim.method ?? null, claim.evidence ?? null, claim.applicantId ?? null,
          claim.finderId ?? null, claim.failures ?? 0, claim.score ?? null,
          claim.round ? JSON.stringify(claim.round) : null, claim.note ?? null,
          claim.claimantConfirmed ? 1 : 0, claim.finderConfirmed ? 1 : 0,
          claim.resolvedAt ?? null, claim.createdAt, claim.updatedAt, claim.review ? JSON.stringify(claim.review) : null,
        );
      },
      (id) => {
        // point_ledger rows referencing the claim cascade-delete with it (FK ON DELETE CASCADE).
        this.stmt("DELETE FROM claims WHERE id = ?").run(id);
      },
    );
    const insertLedger = this.stmt(`
      INSERT OR IGNORE INTO point_ledger (actor_id, claim_id, item_id, delta, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const claim of nextClaims) {
      if (claim.resolvedAt && claim.finderId) {
        insertLedger.run(claim.finderId, claim.id, claim.itemId, 10, "handoff_completed", claim.resolvedAt);
      }
    }

    // ---- agent tasks / photo drafts / notices ----
    const nextTasks = database.agentTasks ?? [];
    let upsertTask: SqliteStatement | undefined;
    syncRows(
      baseline.agentTasks,
      nextTasks,
      (task) => task.id,
      (task, seq) => {
        upsertTask ??= this.stmt(`
          INSERT INTO agent_tasks (id, session_id, intent, details_json, clues_json, embedding_json, initial_json, updates_json, seq)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            session_id = excluded.session_id,
            intent = excluded.intent,
            details_json = excluded.details_json,
            clues_json = excluded.clues_json,
            embedding_json = excluded.embedding_json,
            initial_json = excluded.initial_json,
            updates_json = excluded.updates_json,
            seq = excluded.seq
        `);
        upsertTask.run(
          task.id, task.session ?? null, task.intent ?? "lost",
          JSON.stringify(task.details), JSON.stringify(task.clues),
          hasEmbedding(task.embedding) ? JSON.stringify(task.embedding) : null,
          JSON.stringify(task.initial ?? []), JSON.stringify(task.updates ?? []),
          seq,
        );
      },
      (id) => {
        this.stmt("DELETE FROM agent_tasks WHERE id = ?").run(id);
      },
      true,
    );

    const nextPhotos = database.agentPhotoDrafts ?? [];
    syncRows(
      baseline.agentPhotoDrafts,
      nextPhotos,
      (photo) => `${photo.id}\u0000${photo.session}`,
      (photo) => {
        this.stmt(`
          INSERT OR REPLACE INTO agent_photo_drafts (id, session_id, embedding_json, expires_at)
          VALUES (?, ?, ?, ?)
        `).run(photo.id, photo.session, JSON.stringify(photo.embedding), photo.expiresAt);
      },
      (key) => {
        const [id, session] = key.split("\u0000");
        this.stmt("DELETE FROM agent_photo_drafts WHERE id = ? AND session_id = ?").run(id, session ?? "");
      },
    );

    const nextNotices = database.claimNotices ?? [];
    let upsertNotice: SqliteStatement | undefined;
    syncRows(
      baseline.claimNotices,
      nextNotices,
      (notice) => notice.id,
      (notice, seq) => {
        upsertNotice ??= this.stmt(`
          INSERT INTO claim_notices (id, recipient, item_id, title, text, created_at, seq)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            recipient = excluded.recipient,
            item_id = excluded.item_id,
            title = excluded.title,
            text = excluded.text,
            created_at = excluded.created_at,
            seq = excluded.seq
        `);
        upsertNotice.run(
          notice.id, notice.recipient, notice.itemId, notice.title, notice.text, notice.createdAt,
          seq,
        );
      },
      (id) => {
        this.stmt("DELETE FROM claim_notices WHERE id = ?").run(id);
      },
      true,
    );

    // ---- bikes ----
    let upsertBike: SqliteStatement | undefined;
    syncRows(
      baseline.bikes,
      database.bikes ?? [],
      (bike) => bike.id,
      (bike) => {
        upsertBike ??= this.stmt(`
          INSERT INTO bikes (id, owner_id, brand, vehicle_type, color, image_url, frame_number, parking_zone_id, parking_zone_label, messages_json, created_at, scene_vector)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            owner_id = excluded.owner_id,
            brand = excluded.brand,
            vehicle_type = excluded.vehicle_type,
            color = excluded.color,
            image_url = excluded.image_url,
            frame_number = excluded.frame_number,
            parking_zone_id = excluded.parking_zone_id,
            parking_zone_label = excluded.parking_zone_label,
            messages_json = excluded.messages_json,
            created_at = excluded.created_at,
            scene_vector = excluded.scene_vector
        `);
        upsertBike.run(
          bike.id, bike.ownerId, bike.brand, bike.vehicleType, bike.color,
          bike.imageUrl ?? null, bike.frameNumber,
          bike.parkingZoneId ?? null, bike.parkingZoneLabel ?? null,
          JSON.stringify(bike.messages ?? []), bike.createdAt, bike.sceneVector ? JSON.stringify(bike.sceneVector) : null,
        );
      },
      (id) => {
        this.stmt("DELETE FROM bikes WHERE id = ?").run(id);
      },
    );

    // ---- relocations ----
    let upsertRelocation: SqliteStatement | undefined;
    syncRows(
      baseline.relocations,
      database.relocations ?? [],
      (batch) => batch.id,
      (batch) => {
        upsertRelocation ??= this.stmt(
          "INSERT OR REPLACE INTO relocations(id,moved_at,payload,revision) VALUES(?,?,?,?)",
        );
        upsertRelocation.run(batch.id, batch.movedAt, JSON.stringify(batch), batch.updatedAt ?? "");
      },
      (id) => {
        this.stmt("DELETE FROM relocations WHERE id=?").run(id);
      },
    );

    // ---- parking violations ----
    let upsertViolation: SqliteStatement | undefined;
    syncRows(
      baseline.violations,
      database.violations ?? [],
      (violation) => violation.id,
      (violation) => {
        upsertViolation ??= this.stmt(`
          INSERT INTO parking_violations (id, reporter_id, campus_place_id, location_label, violation_type, description, image_url, status, linked_bike_id, notified_at, resolution_note, created_at, resolved_at, evidence_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            reporter_id = excluded.reporter_id,
            campus_place_id = excluded.campus_place_id,
            location_label = excluded.location_label,
            violation_type = excluded.violation_type,
            description = excluded.description,
            image_url = excluded.image_url,
            status = excluded.status,
            linked_bike_id = excluded.linked_bike_id,
            notified_at = excluded.notified_at,
            resolution_note = excluded.resolution_note,
            created_at = excluded.created_at,
            resolved_at = excluded.resolved_at,
            evidence_json = excluded.evidence_json
        `);
        const evidence = violation.patrol || violation.photoVector || violation.reports || violation.separateIds
          ? JSON.stringify({ patrol: violation.patrol, separateIds: violation.separateIds, photoVector: violation.photoVector, reports: violation.reports })
          : null;
        upsertViolation.run(
          violation.id, violation.reporterId, violation.campusPlaceId ?? null, violation.locationLabel, violation.violationType,
          violation.description ?? null, violation.imageUrl ?? null, violation.status,
          violation.linkedBikeId ?? null, violation.notifiedAt ?? null, violation.resolutionNote ?? null,
          violation.createdAt, violation.resolvedAt ?? null, evidence,
        );
      },
      (id) => {
        this.stmt("DELETE FROM parking_violations WHERE id = ?").run(id);
      },
    );

    // ---- zombie bikes ----
    let upsertZombie: SqliteStatement | undefined;
    syncRows(
      baseline.zombies,
      database.zombies ?? [],
      (zombie) => zombie.id,
      (zombie) => {
        upsertZombie ??= this.stmt(`
          INSERT INTO zombie_bikes (id, title, campus_place_id, location_label, description, image_url, stage, notice_until, reporter_id, created_at, updated_at, early_transfer_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            campus_place_id = excluded.campus_place_id,
            location_label = excluded.location_label,
            description = excluded.description,
            image_url = excluded.image_url,
            stage = excluded.stage,
            notice_until = excluded.notice_until,
            reporter_id = excluded.reporter_id,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at,
            early_transfer_json = excluded.early_transfer_json
        `);
        upsertZombie.run(
          zombie.id, zombie.title, zombie.campusPlaceId ?? null, zombie.locationLabel,
          zombie.description ?? null, zombie.imageUrl ?? null, zombie.stage,
          zombie.noticeUntil ?? null, zombie.reporterId, zombie.createdAt, zombie.updatedAt,
          zombie.earlyTransfer ? JSON.stringify(zombie.earlyTransfer) : null,
        );
      },
      (id) => {
        this.stmt("DELETE FROM zombie_bikes WHERE id = ?").run(id);
      },
    );

    // ---- shared bikes ----
    let upsertShared: SqliteStatement | undefined;
    syncRows(
      baseline.sharedBikes,
      database.sharedBikes ?? [],
      (shared) => shared.id,
      (shared) => {
        upsertShared ??= this.stmt(`
          INSERT INTO shared_bikes (id, code, label, vehicle_type, color, parking_zone_id, parking_zone_label, status, current_borrower_id, borrowed_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            code = excluded.code,
            label = excluded.label,
            vehicle_type = excluded.vehicle_type,
            color = excluded.color,
            parking_zone_id = excluded.parking_zone_id,
            parking_zone_label = excluded.parking_zone_label,
            status = excluded.status,
            current_borrower_id = excluded.current_borrower_id,
            borrowed_at = excluded.borrowed_at
        `);
        upsertShared.run(
          shared.id, shared.code, shared.label, shared.vehicleType, shared.color,
          shared.parkingZoneId, shared.parkingZoneLabel, shared.status,
          shared.currentBorrowerId ?? null, shared.borrowedAt ?? null,
        );
      },
      (id) => {
        this.stmt("DELETE FROM shared_bikes WHERE id = ?").run(id);
      },
    );

    // ---- borrow records ----
    let upsertBorrow: SqliteStatement | undefined;
    syncRows(
      baseline.borrowRecords,
      database.borrowRecords ?? [],
      (record) => record.id,
      (record) => {
        upsertBorrow ??= this.stmt(`
          INSERT INTO borrow_records (id, bike_id, bike_code, bike_label, vehicle_type, borrower_id, from_zone_id, from_zone_label, to_zone_id, to_zone_label, borrowed_at, returned_at, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            bike_id = excluded.bike_id,
            bike_code = excluded.bike_code,
            bike_label = excluded.bike_label,
            vehicle_type = excluded.vehicle_type,
            borrower_id = excluded.borrower_id,
            from_zone_id = excluded.from_zone_id,
            from_zone_label = excluded.from_zone_label,
            to_zone_id = excluded.to_zone_id,
            to_zone_label = excluded.to_zone_label,
            borrowed_at = excluded.borrowed_at,
            returned_at = excluded.returned_at,
            status = excluded.status
        `);
        upsertBorrow.run(
          record.id, record.bikeId, record.bikeCode, record.bikeLabel, record.vehicleType, record.borrowerId,
          record.fromZoneId, record.fromZoneLabel, record.toZoneId ?? null, record.toZoneLabel ?? null,
          record.borrowedAt, record.returnedAt ?? null, record.status,
        );
      },
      (id) => {
        this.stmt("DELETE FROM borrow_records WHERE id = ?").run(id);
      },
    );

    // The cached snapshot is always rebuilt from database rows, never from the in-memory input:
    // this keeps DB normalization, row ordering and filtered rows identical between cache hits and reloads.
    this.snapshotCache = undefined;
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
    const outcome = this.inTransaction(() => {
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
    // The vector UPDATE above bypasses writeSnapshotLocked, so drop the cached snapshot after success.
    if (outcome === "completed") this.invalidateSnapshotCache();
    return outcome;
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
    this.statements.clear();
    this.snapshotCache = undefined;
    this.db.close();
  }
}
