import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Claim, ResetDemoResult, StoredItem } from "@/types/api";
import { seedItems } from "./seed";
import { syncSeedEmbeddings } from "./seed-embeddings";
import { writeJson } from "./json-file";
import { privateVerification } from "./verification";
import type { AgentPhotoDraft, StoredAgentTask } from "@/lib/ai/agent-tasks";
import type { ClaimQuestion } from "@/lib/ai/claim-verification";
import type { ClaimNotice } from "@/types/claim";

export interface StoredClaim extends Claim {
  evidence?: string;
  applicantId?: string;
  finderId?: string;
  failures?: number;
  score?: number;
  round?: { id: string; questions: ClaimQuestion[]; answers: string[] };
  note?: string;
  claimantConfirmed?: boolean;
  finderConfirmed?: boolean;
  resolvedAt?: string;
}

export interface Database {
  version: 1;
  items: StoredItem[];
  claims: StoredClaim[];
  agentTasks?: StoredAgentTask[];
  agentPhotoDrafts?: AgentPhotoDraft[];
  claimNotices?: Array<ClaimNotice & { recipient: string }>;
}

const dataFile = resolve(process.env.CAMPUS_DATA_FILE?.trim() || (
  process.env.VERCEL ? join(tmpdir(), "zhixun-campus", "campus.json") : join("data", "campus.json")
));
const seedCacheFile = join(dirname(dataFile), "seed-embeddings.json");

interface StorageState {
  queue: Promise<void>;
  memoryOnly: boolean;
  snapshot?: Database;
}

const processState = globalThis as typeof globalThis & { campusStores?: Map<string, StorageState> };
const stores = (processState.campusStores ??= new Map());
const storage = stores.get(dataFile) ?? { queue: Promise.resolve(), memoryOnly: false };
stores.set(dataFile, storage);

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = storage.queue.then(operation);
  storage.queue = result.then(() => undefined, () => undefined);
  return result;
}

async function initialDatabase(previous?: StoredItem[]): Promise<Database> {
  const items = seedItems();
  await syncSeedEmbeddings(seedCacheFile, items, previous);
  return { version: 1, items, claims: [] };
}

function restoreClaimState(database: Database): Database {
  const pendingItems = new Set(database.claims.filter(({ status }) => status === "pending").map(({ itemId }) => itemId));
  for (const record of database.items) {
    const { item } = record;
    item.canVerify = privateVerification(record).length >= 2;
    if (item.status === "verifying" && !pendingItems.has(item.id)) item.status = "open";
  }
  return database;
}

function switchToMemory() {
  storage.memoryOnly = true;
  console.warn("[campus] JSON storage unavailable. Using process memory for demo data.");
}

async function save(database: Database): Promise<void> {
  storage.snapshot = structuredClone(database);
  if (storage.memoryOnly) return;

  try {
    await writeJson(dataFile, database);
  } catch {
    switchToMemory();
  }
}

async function load(): Promise<Database> {
  if (storage.memoryOnly) return restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));

  try {
    const database: Database = JSON.parse(await readFile(dataFile, "utf8"));
    if (database?.version !== 1 || !Array.isArray(database.items) || !Array.isArray(database.claims)) {
      throw new Error("Unsupported campus database format");
    }
    restoreClaimState(database);
    if (await syncSeedEmbeddings(seedCacheFile, database.items)) await save(database);
    else storage.snapshot = structuredClone(database);
    return database;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") switchToMemory();
    const database = restoreClaimState(structuredClone(storage.snapshot ?? await initialDatabase()));
    if (!storage.snapshot) await save(database);
    return database;
  }
}

export function readDatabase(): Promise<Database> {
  return serialize(load);
}

export function storageMode(): "file" | "memory" {
  return storage.memoryOnly ? "memory" : "file";
}

export function updateDatabase<T>(change: (database: Database) => T): Promise<T> {
  return serialize(async () => {
    const database = await load();
    const result = change(database);
    await syncSeedEmbeddings(seedCacheFile, database.items);
    await save(database);
    return result;
  });
}

export function resetDatabase(): Promise<ResetDemoResult> {
  return serialize(async () => {
    // The first request after an upgrade can be a reset of an already backfilled DB.
    const current = await load();
    const database = await initialDatabase(current.items);
    await save(database);
    return { reset: true, totalItems: database.items.length };
  });
}
