import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Claim, ResetDemoResult, StoredItem } from "@/types/api";
import type { BikeProfile, BorrowRecord, ParkingViolation, SharedBike, ZombieBike } from "@/types/bike";
import { legacyDemoPlace } from "@/types/api";
import { seedBikes, seedItems, seedSharedBikes, seedViolations, seedZombies } from "./seed";
import { syncSeedEmbeddings } from "./seed-embeddings";
import { writeJson } from "./json-file";
import { privateVerification } from "./verification";
import { isNodeSqliteAvailable, SqliteEngine } from "./sqlite-engine";
import { migrateLegacyActorId, migrateLegacySessionId } from "@/lib/domain/actor-key";
import type { AgentPhotoDraft, StoredAgentTask } from "@/lib/ai/agent-tasks";
import type { ClaimBrief, ClaimRound } from "@/types/claim";
import type { ClaimNotice } from "@/types/claim";

export interface StoredClaim extends Claim {
  evidence?: string;
  applicantId?: string;
  finderId?: string;
  failures?: number;
  score?: number;
  round?: { id: string; questions: unknown[]; answers: string[] };
  note?: string;
  claimantConfirmed?: boolean;
  finderConfirmed?: boolean;
  resolvedAt?: string;
  review?: { reason?: string; lostItemId?: string; contact?: string; rounds?: ClaimRound[]; brief?: ClaimBrief; code?: string };
}

export interface Database {
  version: 1;
  items: StoredItem[];
  claims: StoredClaim[];
  agentTasks?: StoredAgentTask[];
  agentPhotoDrafts?: AgentPhotoDraft[];
  claimNotices?: Array<ClaimNotice & { recipient: string }>;
  bikes?: BikeProfile[];
  violations?: ParkingViolation[];
  relocations?: import("@/types/relocation").StoredRelocation[];
  zombies?: ZombieBike[];
  sharedBikes?: SharedBike[];
  borrowRecords?: BorrowRecord[];
}

export interface StorageEngineInfo {
  engine: "sqlite" | "json" | "memory";
  schemaVersion: number;
  journalMode?: string;
}

const rawDataFile = process.env.CAMPUS_DATA_FILE?.trim();
const rawSqliteFile = process.env.CAMPUS_SQLITE_FILE?.trim();
const requestedEngine = process.env.CAMPUS_STORAGE_ENGINE?.trim().toLowerCase();

function resolveStorageConfig() {
  const defaultDir = process.env.VERCEL ? join(tmpdir(), "zhixun-campus") : "data";
  const isSqlitePath = (value?: string) => Boolean(value && /\.(?:sqlite|sqlite3|db)$/i.test(value));
  // Explicit CAMPUS_STORAGE_ENGINE always takes highest precedence (enabling instant json rollback).
  const wantSqlite = requestedEngine === "json"
    ? false
    : requestedEngine === "sqlite"
      || Boolean(rawSqliteFile)
      || isSqlitePath(rawDataFile);
  const useSqlite = wantSqlite && isNodeSqliteAvailable();

  if (useSqlite) {
    const sqliteFile = resolve(rawSqliteFile || (isSqlitePath(rawDataFile) ? rawDataFile! : join(defaultDir, "campus.sqlite")));
    const jsonFallbackFile = resolve(rawDataFile && !isSqlitePath(rawDataFile) ? rawDataFile : join(dirname(sqliteFile), "campus.json"));
    return {
      mode: "sqlite" as const,
      file: sqliteFile,
      jsonImportFile: jsonFallbackFile,
      seedCacheFile: join(dirname(sqliteFile), "seed-embeddings.json"),
    };
  }

  const jsonFile = resolve(/*turbopackIgnore: true*/ rawDataFile || join(defaultDir, "campus.json"));
  return {
    mode: "json" as const,
    file: jsonFile,
    jsonImportFile: jsonFile,
    seedCacheFile: join(dirname(jsonFile), "seed-embeddings.json"),
  };
}

const config = resolveStorageConfig();

interface StorageState {
  queue: Promise<void>;
  memoryOnly: boolean;
  snapshot?: Database;
  fileStamp?: { mtimeMs: number; size: number };
  sqlite?: SqliteEngine;
}

const processState = globalThis as typeof globalThis & { campusStores?: Map<string, StorageState> };
const stores = (processState.campusStores ??= new Map());
const storeKey = `${config.mode}:${config.file}`;
const storage = stores.get(storeKey) ?? { queue: Promise.resolve(), memoryOnly: false };
stores.set(storeKey, storage);

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = storage.queue.then(operation);
  storage.queue = result.then(() => undefined, () => undefined);
  return result;
}

function getOrOpenSqlite(): SqliteEngine | undefined {
  if (config.mode !== "sqlite" || storage.memoryOnly) return undefined;
  if (!storage.sqlite) {
    try {
      storage.sqlite = new SqliteEngine(config.file);
    } catch (error) {
      // Migration/integrity/schema failures must surface; only true file I/O failures degrade to memory.
      if (!isStorageIoError(error)) throw error;
      switchToMemory("SQLite");
      return undefined;
    }
  }
  return storage.sqlite;
}

async function initialDatabase(previous?: StoredItem[]): Promise<Database> {
  const items = seedItems();
  const bikes = seedBikes();
  const violations = seedViolations();
  const zombies = seedZombies();
  const sharedBikes = seedSharedBikes();
  await syncSeedEmbeddings(config.seedCacheFile, items, previous);
  const demoBike = items.find(({ item }) => item.id === "demo-found-giant-white");
  const now = new Date(Date.now() - 45 * 60_000).toISOString();
  const demoClaims: StoredClaim[] = demoBike ? [{
    id: "demo-claim-bike-review",
    itemId: demoBike.item.id,
    claimantName: "车主",
    passed: false,
    status: "pending",
    method: "manual",
    evidence: "这辆白色捷安特是我的，车架号后四位是 7429，车座下面贴了一张荧光绿的小贴纸，后轮用的是黑色U型锁。",
    applicantId: "demo:loser",
    finderId: "demo:finder",
    createdAt: now,
    updatedAt: now,
    review: { contact: "DemoOwner251" },
  }] : [];
  const demoNotices = demoBike ? [{
    id: "demo-notice-bike-review",
    recipient: "demo:finder",
    itemId: demoBike.item.id,
    title: demoBike.item.title,
    text: "有车主提交了防冒领车核验申请，请核对车架号与隐藏特征后决定是否解锁联系方式。",
    createdAt: now,
  }] : [];
  return { version: 1, items, claims: demoClaims, claimNotices: demoNotices, bikes, violations, zombies, sharedBikes, borrowRecords: [] };
}

function restoreClaimState(database: Database): Database {
  for (const record of database.items) {
    const { item } = record;
    if (record.ownerId) record.ownerId = migrateLegacyActorId(record.ownerId);
    if (item.isDemo) {
      item.campusPlaceId = legacyDemoPlace(item.id, item.campusPlaceId);
      item.description = item.description.replaceAll("二号食堂", "中区食堂");
    }
  }
  for (const bike of database.bikes ?? []) {
    bike.ownerId = migrateLegacyActorId(bike.ownerId) ?? bike.ownerId;
  }
  for (const violation of database.violations ?? []) {
    violation.reporterId = migrateLegacyActorId(violation.reporterId) ?? violation.reporterId;
  }
  for (const zombie of database.zombies ?? []) {
    zombie.reporterId = migrateLegacyActorId(zombie.reporterId) ?? zombie.reporterId;
  }
  for (const notice of database.claimNotices ?? []) {
    notice.recipient = migrateLegacyActorId(notice.recipient) ?? notice.recipient;
  }
  for (const task of database.agentTasks ?? []) {
    if (task.session) task.session = migrateLegacySessionId(task.session);
  }
  for (const draft of database.agentPhotoDrafts ?? []) {
    draft.session = migrateLegacySessionId(draft.session) ?? draft.session;
  }
  const records = new Map(database.items.map(record => [record.item.id, record]));
  for (const claim of database.claims) {
    if (claim.applicantId) claim.applicantId = migrateLegacyActorId(claim.applicantId);
    if (claim.finderId) claim.finderId = migrateLegacyActorId(claim.finderId);
    if (claim.resolvedAt) continue;
    if (claim.status === "approved" && claim.method === "automatic") {
      const record = records.get(claim.itemId);
      if (record?.item.status === "claimed") record.item.status = "open";
      claim.status = "pending";
      claim.passed = false;
      claim.claimantConfirmed = false;
      claim.finderConfirmed = false;
      claim.note = undefined;
      claim.evidence ||= claim.round?.answers.join("；") || undefined;
      claim.method = "manual";
    }
    claim.round = undefined;
  }
  const pendingItems = new Set(database.claims.filter(({ status }) => status === "pending").map(({ itemId }) => itemId));
  for (const record of database.items) {
    const { item } = record;
    item.canVerify = privateVerification(record).length >= 2;
    if (item.status === "verifying" && !pendingItems.has(item.id)) item.status = "open";
  }
  return database;
}

function switchToMemory(backend = "JSON") {
  storage.memoryOnly = true;
  console.warn(`[campus] ${backend} storage unavailable. Using process memory for demo data.`);
}

function trimHistories(database: Database) {
  const { agentTasks, claimNotices } = database;
  const excessTasks = Math.max(0, (agentTasks?.length ?? 0) - 50);
  const excessNotices = Math.max(0, (claimNotices?.length ?? 0) - 200);
  if (excessTasks) agentTasks?.splice(0, excessTasks);
  if (excessNotices) claimNotices?.splice(0, excessNotices);
  return excessTasks > 0 || excessNotices > 0;
}

async function tryImportLegacyJson(): Promise<Database | undefined> {
  if (!existsSync(/*turbopackIgnore: true*/ config.jsonImportFile)) return undefined;
  try {
    const parsed: Database = JSON.parse(await readFile(/*turbopackIgnore: true*/ config.jsonImportFile, "utf8"));
    if (parsed?.version === 1 && Array.isArray(parsed.items) && Array.isArray(parsed.claims) && parsed.items.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore invalid companion JSON and fall back to fresh seed data.
  }
  return undefined;
}

async function save(database: Database): Promise<void> {
  trimHistories(database);
  storage.fileStamp = undefined;
  storage.snapshot = structuredClone(database);
  if (storage.memoryOnly) return;

  if (config.mode === "sqlite") {
    const engine = getOrOpenSqlite();
    if (!engine) return;
    try {
      engine.writeSnapshot(database);
    } catch (error) {
      if (!isStorageIoError(error)) throw error;
      switchToMemory("SQLite");
    }
    return;
  }

  try {
    await writeJson(config.file, database);
  } catch (error) {
    if (!isStorageIoError(error)) throw error;
    switchToMemory("JSON");
  }
}

async function load(): Promise<Database> {
  if (storage.memoryOnly) return restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));

  if (config.mode === "sqlite") {
    const engine = getOrOpenSqlite();
    if (!engine) return restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));
    try {
      if (!engine.hasItems()) {
        const imported = await tryImportLegacyJson();
        const seeded = restoreClaimState(imported ?? await initialDatabase());
        await syncSeedEmbeddings(config.seedCacheFile, seeded.items);
        await save(seeded);
        return seeded;
      }
      const database = restoreClaimState(engine.readSnapshot());
      const trimmed = trimHistories(database);
      if (await syncSeedEmbeddings(config.seedCacheFile, database.items) || trimmed) {
        await save(database);
      } else {
        storage.snapshot = structuredClone(database);
      }
      return database;
    } catch (error) {
      if (!isStorageIoError(error)) throw error;
      switchToMemory("SQLite");
      const database = restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));
      return database;
    }
  }

  try {
    const { mtimeMs, size } = await stat(/*turbopackIgnore: true*/ config.file);
    if (storage.snapshot && storage.fileStamp?.mtimeMs === mtimeMs && storage.fileStamp.size === size) {
      return structuredClone(storage.snapshot);
    }
    const database: Database = JSON.parse(await readFile(/*turbopackIgnore: true*/ config.file, "utf8"));
    if (database?.version !== 1 || !Array.isArray(database.items) || !Array.isArray(database.claims)) {
      throw new Error("Unsupported campus database format");
    }
    restoreClaimState(database);
    const trimmed = trimHistories(database);
    if (await syncSeedEmbeddings(config.seedCacheFile, database.items) || trimmed) await save(database);
    else {
      storage.snapshot = structuredClone(database);
      storage.fileStamp = { mtimeMs, size };
    }
    return database;
  } catch (error) {
    storage.fileStamp = undefined;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      const database = restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));
      if (!storage.snapshot) await save(database);
      return database;
    }
    // Only real file I/O failures degrade to memory; corrupt/invalid JSON must surface instead of
    // silently running on a throwaway in-memory copy of the data.
    if (!isStorageIoError(error)) throw error;
    switchToMemory("JSON");
    const database = restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));
    if (!storage.snapshot) await save(database);
    return database;
  }
}

export function activeSqliteEngine(): SqliteEngine | undefined {
  return getOrOpenSqlite();
}

export function storageEngineInfo(): StorageEngineInfo {
  if (storage.memoryOnly) return { engine: "memory", schemaVersion: 0 };
  if (config.mode === "sqlite") {
    const engine = getOrOpenSqlite();
    if (engine) {
      return {
        engine: "sqlite",
        schemaVersion: engine.schemaVersion(),
        journalMode: engine.journalMode,
      };
    }
    return { engine: "memory", schemaVersion: 0 };
  }
  return { engine: "json", schemaVersion: 1 };
}

export function getActorPointsFromLedger(actorId: string): number | undefined {
  const engine = getOrOpenSqlite();
  return engine ? engine.getActorLedgerPoints(actorId) : undefined;
}

export function readDatabase(): Promise<Database> {
  return serialize(load);
}

export function storageMode(): "file" | "memory" {
  return storage.memoryOnly ? "memory" : "file";
}

export interface UpdateDatabaseOptions<T> {
  afterWriteLocked?: (engine: SqliteEngine, result: T) => void;
}

function isStorageIoError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  if (typeof code === "string" && /^(?:ERR_SQLITE_(?:BUSY|LOCKED|IOERR|FULL|READONLY|CANTOPEN|PERM|PROTOCOL|NOTADB)|EACCES|EROFS|ENOSPC|EIO|ENOENT|EPERM|EMFILE|EBUSY|ETXTBSY)$/i.test(code)) {
    return true;
  }
  // Do not treat generic SQLite constraint/schema/corruption errors as recoverable I/O failures.
  return /sqlite_(?:busy|locked|ioerr|full|readonly|cantopen|perm|protocol|notadb)|database is locked|database table is locked|attempt to write a readonly database|readonly database|disk i\/o error|database or disk is full|unable to open database file|no space left on device/i.test(error.message);
}

export function updateDatabase<T>(
  change: (database: Database) => T,
  options?: UpdateDatabaseOptions<T>,
): Promise<T> {
  return serialize(async () => {
    if (config.mode === "sqlite" && !storage.memoryOnly) {
      const engine = getOrOpenSqlite();
      if (engine) {
        // Ensure initial seeding / legacy JSON import has completed before entering the write transaction.
        if (!engine.hasItems()) await load();
        let callbackThrew = false;
        try {
          const { result, snapshot } = engine.inTransaction(() => {
            // Read latest committed state AFTER acquiring BEGIN IMMEDIATE lock so concurrent processes never lose updates.
            const database = restoreClaimState(engine.readSnapshot());
            let outcome: T;
            try {
              outcome = change(database);
            } catch (err) {
              callbackThrew = true;
              throw err;
            }
            trimHistories(database);
            engine.writeSnapshotLocked(database);
            options?.afterWriteLocked?.(engine, outcome);
            return { result: outcome, snapshot: database };
          });
          storage.snapshot = structuredClone(snapshot);
          await syncSeedEmbeddings(config.seedCacheFile, snapshot.items);
          return result;
        } catch (error) {
          // Business or ordinary callback errors MUST roll back and propagate verbatim — never degrade to memory or re-run!
          if (callbackThrew || !isStorageIoError(error)) throw error;
          switchToMemory("SQLite");
        }
      }
    }

    const database = await load();
    const result = change(database);
    await syncSeedEmbeddings(config.seedCacheFile, database.items);
    await save(database);
    return result;
  });
}

export function resetDatabase(): Promise<ResetDemoResult> {
  return serialize(async () => {
    const current = await load();
    const database = await initialDatabase(current.items);
    await save(database);
    return { reset: true, totalItems: database.items.length };
  });
}
