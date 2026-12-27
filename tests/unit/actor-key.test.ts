import { describe, expect, it } from "vitest";
import { migrateLegacyActorId, migrateLegacySessionId, sessionActorKey } from "@/lib/domain/actor-key";

describe("sessionActorKey", () => {
  const rawSession = "a".repeat(64);

  it("将原始会话 Cookie 哈希为 32 位操作者键且结果稳定", () => {
    const key = sessionActorKey(rawSession);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).toBe(sessionActorKey(rawSession));
    expect(key).not.toBe(rawSession);
    expect(key).not.toBe(sessionActorKey("b".repeat(64)));
  });

  it("幂等迁移旧 64 位会话 ID 和旧操作者 ID", () => {
    const key = sessionActorKey(rawSession);
    expect(migrateLegacySessionId(rawSession)).toBe(key);
    expect(migrateLegacySessionId(key)).toBe(key);
    expect(migrateLegacySessionId("custom-actor")).toBe("custom-actor");
    expect(migrateLegacySessionId(undefined)).toBeUndefined();
    expect(migrateLegacySessionId(null)).toBeUndefined();

    expect(migrateLegacyActorId(`${rawSession}:admin`)).toBe(`${key}:admin`);
    expect(migrateLegacyActorId(`${key}:loser`)).toBe(`${key}:loser`);
    expect(migrateLegacyActorId("legacy-id")).toBe("legacy-id");
    expect(migrateLegacyActorId(undefined)).toBeUndefined();
  });
});
