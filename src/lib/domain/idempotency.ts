import { createHash } from "node:crypto";
import { activeSqliteEngine } from "@/lib/db/store";
import type { IdempotencyRecord } from "@/lib/db/sqlite-engine";
import { ApiError } from "@/app/api/_http";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

interface InFlightEntry {
  payloadHash: string;
  promise: Promise<{ status: number; body: unknown }>;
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

function lookup(scope: string, keyHash: string): IdempotencyRecord | undefined {
  const engine = activeSqliteEngine();
  if (engine) return engine.lookupIdempotency(scope, keyHash);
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

function save(record: IdempotencyRecord): void {
  const engine = activeSqliteEngine();
  if (engine) {
    engine.saveIdempotency(record);
    return;
  }
  if (memoryStore.size >= 500) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey) memoryStore.delete(oldestKey);
  }
  memoryStore.set(`${record.scope}:${record.keyHash}`, record);
}

export async function withIdempotency<T>(
  request: Request,
  scope: string,
  payload: unknown,
  execute: () => Promise<{ status: number; body: T }>,
): Promise<{ status: number; body: T; replayed: boolean }> {
  const rawKey = request.headers.get("idempotency-key")?.trim();
  if (!rawKey) {
    const result = await execute();
    return { ...result, replayed: false };
  }
  if (!KEY_PATTERN.test(rawKey)) {
    throw new ApiError(400, "invalid_idempotency_key", "幂等键格式无效（需 8–128 位字母、数字或连字符）。");
  }

  const keyHash = sha256(rawKey);
  const payloadHash = sha256(JSON.stringify(canonicalize(payload)));
  const composite = `${scope}:${keyHash}`;

  // 1. Check persisted/cached completed idempotency record first.
  const existing = lookup(scope, keyHash);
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

  // 2. Single-flight lock: coalesce concurrent requests carrying the same idempotency key.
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

  // 3. Register in-flight promise synchronously BEFORE awaiting execute() to close the concurrency window.
  const workPromise = (async () => {
    const result = await execute();
    if (result.status < 500) {
      save({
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
