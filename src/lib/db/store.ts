import { readFile, stat } from "node:fs/promises";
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
  round?: { id: string; format?: "private-open"; questions: ClaimQuestion[]; answers: string[] };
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
  fileStamp?: { mtimeMs: number; size: number };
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
  const demoCard = items.find(({ item }) => item.id === "demo-found-card");
  const now = new Date(Date.now() - 45 * 60_000).toISOString();
  const demoClaims: StoredClaim[] = demoCard ? [{
    id: "demo-claim-card-review",
    itemId: demoCard.item.id,
    claimantName: "失主（演示）",
    passed: false,
    status: "pending",
    method: "manual",
    evidence: "校园卡套是深蓝色带挂绳的，夹层里面贴了一张橘色小猫咪贴纸，应该是在弘文楼二楼饮水机旁掉的。",
    applicantId: "demo:loser",
    finderId: "demo:finder",
    createdAt: now,
    updatedAt: now,
    failures: 1,
  }] : [];
  const demoNotices = demoCard ? [{
    id: "demo-notice-card-review",
    recipient: "demo:finder",
    itemId: demoCard.item.id,
    title: demoCard.item.title,
    text: "有失主提交了人工认领复核申请，请核对夹层贴纸线索后决定是否解锁联系方式。",
    createdAt: now,
  }] : [];
  return { version: 1, items, claims: demoClaims, claimNotices: demoNotices };
}

function restoreClaimState(database: Database): Database {
  for (const claim of database.claims) {
    if (claim.round && claim.round.format !== "private-open") claim.round = undefined;
  }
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

function trimHistories(database: Database) {
  const { agentTasks, claimNotices } = database;
  const excessTasks = Math.max(0, (agentTasks?.length ?? 0) - 50);
  const excessNotices = Math.max(0, (claimNotices?.length ?? 0) - 200);
  if (excessTasks) agentTasks?.splice(0, excessTasks);
  if (excessNotices) claimNotices?.splice(0, excessNotices);
  return excessTasks > 0 || excessNotices > 0;
}

async function save(database: Database): Promise<void> {
  trimHistories(database);
  // Validate the newly renamed file on its first read, including external replacements.
  storage.fileStamp = undefined;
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
    const { mtimeMs, size } = await stat(dataFile);
    if (storage.snapshot && storage.fileStamp?.mtimeMs === mtimeMs && storage.fileStamp.size === size) {
      return structuredClone(storage.snapshot);
    }
    const database: Database = JSON.parse(await readFile(dataFile, "utf8"));
    if (database?.version !== 1 || !Array.isArray(database.items) || !Array.isArray(database.claims)) {
      throw new Error("Unsupported campus database format");
    }
    restoreClaimState(database);
    const trimmed = trimHistories(database);
    if (await syncSeedEmbeddings(seedCacheFile, database.items) || trimmed) await save(database);
    else {
      storage.snapshot = structuredClone(database);
      storage.fileStamp = { mtimeMs, size };
    }
    return database;
  } catch (error) {
    storage.fileStamp = undefined;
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
