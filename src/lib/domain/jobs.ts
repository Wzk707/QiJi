import { randomUUID } from "node:crypto";
import { activeSqliteEngine, readDatabase, updateDatabase } from "@/lib/db/store";
import type { BackgroundJobRecord } from "@/lib/db/sqlite-engine";
import { embed, hasEmbedding, itemEmbeddingText } from "@/lib/ai/embedding";

export interface JobSummary {
  pending: number;
  running: number;
  completed: number;
  failed: number;
}

const PERIODIC_SWEEP_MS = 30_000;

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
  // Kick off an initial non-blocking check so jobs persisted before restart are picked up promptly.
  scheduleJobDrain(500);
}

async function drainJobsInBackground(): Promise<void> {
  if (worker.draining) return;
  worker.draining = true;
  try {
    await processDueJobs({ limit: 5 });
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

export function enqueueEmbeddingBackfill(itemId: string): { enqueued: boolean; id: string } {
  return enqueueJob({
    kind: "embedding.backfill",
    dedupeKey: `embedding.backfill:${itemId}`,
    payload: { itemId },
    maxAttempts: 3,
    delayMs: 2000,
  });
}

async function defaultJobHandler(job: BackgroundJobRecord): Promise<void> {
  if (job.kind === "embedding.backfill") {
    const itemId = typeof job.payload.itemId === "string" ? job.payload.itemId : "";
    if (!itemId) return;
    const { items } = await readDatabase();
    const record = items.find(({ item }) => item.id === itemId);
    if (!record || hasEmbedding(record.embedding)) return;
    const vector = await embed({ description: itemEmbeddingText(record.item), image: record.item.imageUrl });
    if (!hasEmbedding(vector)) {
      throw new Error("Embedding provider returned empty vector");
    }
    await updateDatabase((database) => {
      const target = database.items.find(({ item }) => item.id === itemId);
      if (target) target.embedding = vector;
    });
    return;
  }
  throw new Error(`Unsupported background job kind: ${job.kind}`);
}

export async function processDueJobs(options?: {
  limit?: number;
  retryDelayMs?: number;
  handlers?: Record<string, (job: BackgroundJobRecord) => Promise<void>>;
}): Promise<{ processed: number; completed: number; requeued: number; failed: number }> {
  const limit = options?.limit ?? 5;
  const engine = activeSqliteEngine();
  const claimed: BackgroundJobRecord[] = engine
    ? engine.claimDueJobs(limit)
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
      if (custom) await custom(job);
      else await defaultJobHandler(job);

      if (engine) {
        if (engine.completeJob(job.id, job.claimToken)) completed += 1;
      } else {
        job.status = "completed";
        job.lastError = undefined;
        job.updatedAt = new Date().toISOString();
        completed += 1;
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
