import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Claim, ResetDemoResult, StoredItem } from "@/types/api";
import { seedItems } from "./seed";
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

function initialDatabase(): Database {
  return { version: 1, items: seedItems(), claims: [] };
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

  const temporary = `${dataFile}.${randomUUID()}.tmp`;
  try {
    await mkdir(dirname(dataFile), { recursive: true });
    await writeFile(temporary, JSON.stringify(database), { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temporary, dataFile);
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
    switchToMemory();
  }
}

async function load(): Promise<Database> {
  if (storage.memoryOnly) return restoreClaimState(structuredClone(storage.snapshot ?? initialDatabase()));

  try {
    const database: Database = JSON.parse(await readFile(dataFile, "utf8"));
    if (database?.version !== 1 || !Array.isArray(database.items) || !Array.isArray(database.claims)) {
      throw new Error("Unsupported campus database format");
    }
    restoreClaimState(database);
    storage.snapshot = structuredClone(database);
    return database;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") switchToMemory();
    const database = restoreClaimState(structuredClone(storage.snapshot ?? initialDatabase()));
    if (!storage.snapshot) await save(database);
    return database;
  }
}

export function readDatabase(): Promise<Database> {
  return serialize(load);
}

export function updateDatabase<T>(change: (database: Database) => T): Promise<T> {
  return serialize(async () => {
    const database = await load();
    const result = change(database);
    await save(database);
    return result;
  });
}

export function resetDatabase(): Promise<ResetDemoResult> {
  return serialize(async () => {
    const database = initialDatabase();
    await save(database);
    return { reset: true, totalItems: database.items.length };
  });
}
