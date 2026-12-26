import { createHash } from "node:crypto";

const RAW_SESSION_RE = /^[0-9a-f]{64}$/;
const LEGACY_ACTOR_RE = /^([0-9a-f]{64}):(loser|finder|admin)$/;

// Decouple stored business actor ID from raw 64-hex session cookie value.
export function sessionActorKey(rawSession: string): string {
  return createHash("sha256").update(`ptu-actor:${rawSession}`).digest("hex").slice(0, 32);
}

// Idempotently migrate legacy raw 64-hex session IDs to hashed 32-hex actor keys.
export function migrateLegacySessionId(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return RAW_SESSION_RE.test(value) ? sessionActorKey(value) : value;
}

// Idempotently migrate legacy "${raw64}:${role}" actor IDs to "${actorKey}:${role}".
export function migrateLegacyActorId(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const match = LEGACY_ACTOR_RE.exec(value);
  if (!match) return value;
  return `${sessionActorKey(match[1])}:${match[2]}`;
}
