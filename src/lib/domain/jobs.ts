import { randomUUID } from "node:crypto";
import { activeSqliteEngine, readDatabase, updateDatabase } from "@/lib/db/store";
import type { BackgroundJobRecord, SqliteEngine } from "@/lib/db/sqlite-engine";
import { embed, hasEmbedding, itemEmbeddingFingerprint, itemEmbeddingText } from "@/lib/ai/embedding";

export interface JobSummary {
  pending: number;
  running: number;
  completed: number;
  failed: number;
}

const PERIODIC_SWEEP_MS = 30_000;
const MAX_JOBS_PER_DRAIN = 5;

interface WorkerState {
  draining: boolean;
  timer?: ReturnType<typeof setTimeout>;
  interval?: ReturnType<typeof setInterval>;
}

const g = globalThis as typeof globalThis & {
  campusMemoryJobs?: BackgroundJobRecord[];
  campusJobWorker?: WorkerState;
};
const memoryJobs = (g.campusMemoryJobs ??= []);
const worker = (g.campusJobWorker ??= { draining: false });

function nextMemoryRunAfter(): number | undefined {
  let min: number | undefined;
  for (const job of memoryJobs) {
    if (job.status === "pending" && (min === undefined || job.runAfter < min)) {
      min = job.runAfter;
    }
  }
  return min;
}

export function scheduleJobDrain(delayMs = 1000): void {
  if (worker.timer) clearTimeout(worker.timer);
  const clamped = Math.max(50, Math.min(delayMs, 60_000));
  worker.timer = setTimeout(() => {
    worker.timer = undefined;
    void drainJobsInBackground();
  }, clamped);
  worker.timer.unref?.();
}

export function ensureJobWorkerStarted(): void {
  if (worker.interval) return;
  worker.interval = setInterval(() => {
    void drainJobsInBackground();
  }, PERIODIC_SWEEP_MS);
  worker.interval.unref?.();
  scheduleJobDrain(500);
}

async function drainJobsInBackground(): Promise<void> {
  if (worker.draining) return;
  worker.draining = true;
  try {
    // Claim and process 1 job at a time so later jobs never burn their lease waiting behind earlier ones.
    for (let i = 0; i < MAX_JOBS_PER_DRAIN; i += 1) {
      const batch = await processDueJobs({ limit: 1 });
      if (batch.processed === 0) break;
    }
  } catch (error) {
    console.warn("[jobs] Background drain error:", error instanceof Error ? error.message : String(error));
  } finally {
    worker.draining = false;
    const engine = activeSqliteEngine();
    const nextRun = engine ? engine.nextPendingRunAfter() : nextMemoryRunAfter();
    if (nextRun !== undefined) {
      scheduleJobDrain(Math.max(100, nextRun - Date.now()));
    }
  }
}

export function enqueueJob(input: {
  kind: string;
  dedupeKey?: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
  delayMs?: number;
}): { enqueued: boolean; id: string } {
  const id = randomUUID();
  const engine = activeSqliteEngine();
  if (engine) {
    const enqueued = engine.enqueueJob({ id, ...input });
    if (enqueued) {
      ensureJobWorkerStarted();
      scheduleJobDrain(input.delayMs ?? 200);
    }
    return { enqueued, id };
  }
  if (input.dedupeKey && memoryJobs.some((job) => job.dedupeKey === input.dedupeKey && (job.status === "pending" || job.status === "running"))) {
    return { enqueued: false, id };
  }
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  memoryJobs.push({
    id,
    kind: input.kind,
    dedupeKey: input.dedupeKey,
    payload: input.payload,
    status: "pending",
    attempts: 0,
    maxAttempts: input.maxAttempts ?? 3,
    runAfter: now + (input.delayMs ?? 0),
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  if (memoryJobs.length > 200) memoryJobs.shift();
  ensureJobWorkerStarted();
  scheduleJobDrain(input.delayMs ?? 200);
  return { enqueued: true, id };
}

export function enqueueEmbeddingBackfillLocked(engine: SqliteEngine, itemId: string, contentFingerprint: string): boolean {
  return engine.enqueueJobLocked({
    id: randomUUID(),
    kind: "embedding.backfill",
    dedupeKey: `embedding.backfill:${itemId}`,
    payload: { itemId, contentFingerprint },
    maxAttempts: 3,
    delayMs: 2000,
  });
}

export function enqueueEmbeddingBackfill(itemId: string, contentFingerprint?: string): { enqueued: boolean; id: string } {
  return enqueueJob({
    kind: "embedding.backfill",
    dedupeKey: `embedding.backfill:${itemId}`,
    payload: contentFingerprint ? { itemId, contentFingerprint } : { itemId },
    maxAttempts: 3,
    delayMs: 2000,
  });
}

export async function runEmbeddingBackfillJob(
  job: BackgroundJobRecord,
  options?: {
    engine?: SqliteEngine;
    embedFn?: (input: { description?: string; image?: string }) => Promise<number[] | undefined>;
  },
): Promise<"completed" | "already_embedded" | "stale_lease" | "requeued_stale_content"> {
  const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
  const engine = options?.engine ?? activeSqliteEngine();
  if (!itemId) {
    if (engine) return engine.completeJob(job.id, job.claimToken) ? "completed" : "stale_lease";
    return "completed";
  }

  const snapshot = engine ? engine.readSnapshot() : await readDatabase();
  const record = snapshot.items.find(({ item }) => item.id === itemId);
  if (!record || hasEmbedding(record.embedding)) {
    if (engine) return engine.completeJob(job.id, job.claimToken) ? "already_embedded" : "stale_lease";
    return "already_embedded";
  }

  // Always compute fingerprint from the exact content snapshot we pass into embed().
  const expectedContentFingerprint = itemEmbeddingFingerprint(record.item);
  const computeEmbed = options?.embedFn ?? embed;
  const vector = await computeEmbed({ description: itemEmbeddingText(record.item), image: record.item.imageUrl });
  if (!hasEmbedding(vector)) {
    throw new Error("Embedding provider returned empty vector");
  }

  if (engine) {
    // Atomically verify claim_token + lease_until + embedding_json IS NULL + content fingerprint, write vector, AND complete job!
    return engine.completeEmbeddingBackfillIfOwned({
      jobId: job.id,
      claimToken: job.claimToken,
      itemId,
      expectedContentFingerprint,
      vector: vector!,
    });
  }

  await updateDatabase((database) => {
    const target = database.items.find(({ item }) => item.id === itemId);
    if (target && !hasEmbedding(target.embedding) && itemEmbeddingFingerprint(target.item) === expectedContentFingerprint) {
      target.embedding = vector;
    }
  });
  return "completed";
}

export async function processDueJobs(options?: {
  limit?: number;
  leaseMs?: number;
  retryDelayMs?: number;
  handlers?: Record<string, (job: BackgroundJobRecord) => Promise<void>>;
}): Promise<{ processed: number; completed: number; requeued: number; failed: number }> {
  const limit = options?.limit ?? 1;
  const engine = activeSqliteEngine();
  const claimed: BackgroundJobRecord[] = engine
    ? engine.claimDueJobs(limit, options?.leaseMs)
    : (() => {
        const now = Date.now();
        const due = memoryJobs.filter((job) => job.status === "pending" && job.runAfter <= now).slice(0, limit);
        for (const job of due) {
          job.status = "running";
          job.attempts += 1;
          job.updatedAt = new Date(now).toISOString();
        }
        return due;
      })();

  let completed = 0;
  let requeued = 0;
  let failed = 0;

  for (const job of claimed) {
    try {
      const custom = options?.handlers?.[job.kind];
      if (custom) {
        await custom(job);
        if (engine) {
          if (engine.completeJob(job.id, job.claimToken)) completed += 1;
        } else {
          job.status = "completed";
          job.lastError = undefined;
          job.updatedAt = new Date().toISOString();
          completed += 1;
        }
      } else if (job.kind === "embedding.backfill") {
        const outcome = await runEmbeddingBackfillJob(job, { engine });
        if (outcome === "completed" || outcome === "already_embedded") {
          if (!engine) {
            job.status = "completed";
            job.lastError = undefined;
            job.updatedAt = new Date().toISOString();
          }
          completed += 1;
        } else if (outcome === "requeued_stale_content") {
          requeued += 1;
        }
      } else {
        throw new Error(`Unsupported background job kind: ${job.kind}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (engine) {
        const next = engine.failJob(job.id, message, options?.retryDelayMs, job.claimToken);
        if (next === "requeued") requeued += 1;
        else if (next === "failed") failed += 1;
      } else if (job.attempts < job.maxAttempts) {
        const backoff = options?.retryDelayMs ?? Math.min(60_000, 1500 * 2 ** (job.attempts - 1));
        job.status = "pending";
        job.lastError = message.slice(0, 300);
        job.runAfter = Date.now() + backoff;
        job.updatedAt = new Date().toISOString();
        requeued += 1;
      } else {
        job.status = "failed";
        job.lastError = message.slice(0, 300);
        job.updatedAt = new Date().toISOString();
        failed += 1;
      }
    }
  }

  return { processed: claimed.length, completed, requeued, failed };
}

export function getJobQueueSummary(): JobSummary {
  ensureJobWorkerStarted();
  const engine = activeSqliteEngine();
  if (engine) return engine.jobSummary();
  const summary: JobSummary = { pending: 0, running: 0, completed: 0, failed: 0 };
  for (const job of memoryJobs) {
    summary[job.status] += 1;
  }
  return summary;
}
