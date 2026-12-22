import { createHash } from "node:crypto";
import { activeSqliteEngine } from "@/lib/db/store";
import type { IdempotencyRecord, SqliteEngine } from "@/lib/db/sqlite-engine";
import { ApiError } from "@/app/api/_http";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const IN_PROGRESS_LEASE_MS = 30_000;
const WAIT_TIMEOUT_MS = 8_000;
const WAIT_POLL_MS = 35;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export class IdempotencyLeaseLostError extends Error {
  constructor() {
    super("Idempotency lease expired or taken over by another worker");
    this.name = "IdempotencyLeaseLostError";
  }
}

interface InFlightEntry {
  payloadHash: string;
  promise: Promise<{ status: number; body: unknown }>;
}

export interface IdempotencyContext<T> {
  commitInTx: (engine: SqliteEngine, status: number, body: T) => void;
}

const g = globalThis as typeof globalThis & {
  campusIdempotency?: Map<string, IdempotencyRecord>;
  campusIdempotencyInFlight?: Map<string, InFlightEntry>;
};
const memoryStore = (g.campusIdempotency ??= new Map());
const inFlightStore = (g.campusIdempotencyInFlight ??= new Map());

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) out[key] = canonicalize(entry);
    }
    return out;
  }
  return value;
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function lookupMemory(scope: string, keyHash: string): IdempotencyRecord | undefined {
  const now = Date.now();
  const composite = `${scope}:${keyHash}`;
  const entry = memoryStore.get(composite);
  if (!entry) return undefined;
  if (entry.expiresAt <= now) {
    memoryStore.delete(composite);
    return undefined;
  }
  return entry;
}

function saveMemory(record: IdempotencyRecord): void {
  if (memoryStore.size >= 500) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey) memoryStore.delete(oldestKey);
  }
  memoryStore.set(`${record.scope}:${record.keyHash}`, record);
}

async function waitForCrossProcessCompletion<T>(
  engine: SqliteEngine,
  scope: string,
  keyHash: string,
  payloadHash: string,
): Promise<{ status: number; body: T; replayed: boolean } | undefined> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS));
    const current = engine.lookupIdempotency(scope, keyHash);
    if (!current) {
      return undefined;
    }
    if (current.payloadHash !== payloadHash) {
      throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同的请求参数。");
    }
    if (current.statusCode > 0) {
      return {
        status: current.statusCode,
        body: JSON.parse(current.responseJson) as T,
        replayed: true,
      };
    }
  }
  throw new ApiError(409, "idempotency_in_progress", "相同幂等请求正在处理中，请稍后重试。");
}

export async function withIdempotency<T>(
  request: Request,
  scope: string,
  payload: unknown,
  execute: (ctx: IdempotencyContext<T>) => Promise<{ status: number; body: T }>,
): Promise<{ status: number; body: T; replayed: boolean }> {
  const rawKey = request.headers.get("idempotency-key")?.trim();
  if (!rawKey) {
    const result = await execute({ commitInTx: () => undefined });
    return { ...result, replayed: false };
  }
  if (!KEY_PATTERN.test(rawKey)) {
    throw new ApiError(400, "invalid_idempotency_key", "幂等键格式无效（需 8–128 位字母、数字或连字符）。");
  }

  const keyHash = sha256(rawKey);
  const payloadHash = sha256(JSON.stringify(canonicalize(payload)));
  const composite = `${scope}:${keyHash}`;

  // Fast path: in-process single-flight coalescing.
  const running = inFlightStore.get(composite);
  if (running) {
    if (running.payloadHash !== payloadHash) {
      throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同的请求参数。");
    }
    const result = await running.promise;
    return {
      status: result.status,
      body: structuredClone(result.body) as T,
      replayed: true,
    };
  }

  const engine = activeSqliteEngine();
  if (engine) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const reserved = engine.reserveIdempotency(scope, keyHash, payloadHash, IN_PROGRESS_LEASE_MS);
      if (reserved.state === "conflict") {
        throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同的请求参数。");
      }
      if (reserved.state === "completed") {
        return {
          status: reserved.record.statusCode,
          body: JSON.parse(reserved.record.responseJson) as T,
          replayed: true,
        };
      }
      if (reserved.state === "in_progress") {
        const awaited = await waitForCrossProcessCompletion<T>(engine, scope, keyHash, payloadHash);
        if (awaited) return awaited;
        continue;
      }

      const { ownerToken } = reserved;
      let committedInTx = false;
      const ctx: IdempotencyContext<T> = {
        commitInTx(txEngine, status, body) {
          if (status >= 500) return;
          const ok = txEngine.saveIdempotencyIfOwnedLocked({
            scope,
            keyHash,
            payloadHash,
            statusCode: status,
            responseJson: JSON.stringify(body),
            expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
          }, ownerToken);
          // Throwing inside the BEGIN IMMEDIATE transaction rolls back the business mutation automatically!
          if (!ok) throw new IdempotencyLeaseLostError();
          committedInTx = true;
        },
      };

      const workPromise = (async () => {
        try {
          const result = await execute(ctx);
          if (!committedInTx && result.status < 500) {
            const ok = engine.saveIdempotencyIfOwned({
              scope,
              keyHash,
              payloadHash,
              statusCode: result.status,
              responseJson: JSON.stringify(result.body),
              expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
            }, ownerToken);
            if (!ok) throw new IdempotencyLeaseLostError();
          } else if (result.status >= 500 && !committedInTx) {
            engine.releaseIdempotency(scope, keyHash, ownerToken);
          }
          return result;
        } catch (error) {
          if (!committedInTx) {
            try {
              engine.releaseIdempotency(scope, keyHash, ownerToken);
            } catch {
              // Ignore secondary release error.
            }
          }
          throw error;
        }
      })();

      inFlightStore.set(composite, { payloadHash, promise: workPromise });
      try {
        const result = await workPromise;
        return { ...result, replayed: false };
      } catch (error) {
        if (error instanceof IdempotencyLeaseLostError) {
          // Our business transaction was cleanly rolled back; return the authoritative takeover result if available.
          const current = engine.lookupIdempotency(scope, keyHash);
          if (current) {
            if (current.payloadHash !== payloadHash) {
              throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同的请求参数。");
            }
            if (current.statusCode > 0) {
              return {
                status: current.statusCode,
                body: JSON.parse(current.responseJson) as T,
                replayed: true,
              };
            }
            const awaited = await waitForCrossProcessCompletion<T>(engine, scope, keyHash, payloadHash);
            if (awaited) return awaited;
          }
          throw new ApiError(409, "idempotency_lease_expired", "幂等请求处理超时且租约已失效，请重新发起。");
        }
        throw error;
      } finally {
        inFlightStore.delete(composite);
      }
    }
    throw new ApiError(409, "idempotency_in_progress", "相同幂等请求正在处理中，请稍后重试。");
  }

  // Fallback for JSON / memory storage mode.
  const existing = lookupMemory(scope, keyHash);
  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同的请求参数。");
    }
    return {
      status: existing.statusCode,
      body: JSON.parse(existing.responseJson) as T,
      replayed: true,
    };
  }

  const workPromise = (async () => {
    const result = await execute({ commitInTx: () => undefined });
    if (result.status < 500) {
      saveMemory({
        scope,
        keyHash,
        payloadHash,
        statusCode: result.status,
        responseJson: JSON.stringify(result.body),
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
    }
    return result;
  })();

  inFlightStore.set(composite, { payloadHash, promise: workPromise });
  try {
    const result = await workPromise;
    return { ...result, replayed: false };
  } finally {
    inFlightStore.delete(composite);
  }
}
