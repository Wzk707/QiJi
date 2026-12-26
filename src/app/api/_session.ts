import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sessionActorKey } from "@/lib/domain/actor-key";
import type { DemoRole } from "@/types/api";
import { ApiError } from "./_http";

export const DEMO_SESSION = "campus_demo";
export { sessionActorKey };

export function isDemoModeEnabled(): boolean {
  return process.env.CAMPUS_DEMO_MODE?.trim().toLowerCase() !== "false";
}

export function isResetConfigured(): boolean {
  return Boolean(process.env.CAMPUS_ADMIN_TOKEN?.trim() || process.env.CAMPUS_RESET_TOKEN?.trim());
}

function constantTimeMatch(expected: string | undefined, supplied: string | null): boolean {
  if (!expected?.trim() || !supplied?.trim()) return false;
  return timingSafeEqual(
    createHash("sha256").update(expected.trim()).digest(),
    createHash("sha256").update(supplied.trim()).digest(),
  );
}

export function hasAdminCredentialFromHeaders(hdrs: Pick<Headers, "get">): boolean {
  const adminToken = process.env.CAMPUS_ADMIN_TOKEN?.trim() || process.env.CAMPUS_RESET_TOKEN?.trim();
  const supplied = hdrs.get("x-admin-token") ?? hdrs.get("x-campus-reset-token");
  return constantTimeMatch(adminToken, supplied);
}

export function hasAdminCredential(request: Request): boolean {
  return hasAdminCredentialFromHeaders(request.headers);
}

export async function demoSession() {
  const cookie = (await cookies()).get(DEMO_SESSION)?.value;
  return cookie && /^[0-9a-f]{64}$/.test(cookie) ? cookie : undefined;
}

export async function actor(request: Request, expected?: DemoRole) {
  const rawSession = await demoSession();
  if (!rawSession) throw new ApiError(401, "session_required", "请刷新页面开启演示会话。");
  const role = request.headers.get("x-demo-role") ?? "loser";
  if ((role !== "loser" && role !== "finder" && role !== "admin") || (expected && role !== expected)) {
    throw new ApiError(403, "role_required", "请切换到对应的操作身份。");
  }
  if (role === "admin" && !isDemoModeEnabled() && !hasAdminCredential(request)) {
    throw new ApiError(403, "admin_auth_required", "正式模式下需要服务端管理员授权凭据。");
  }
  const actorKey = sessionActorKey(rawSession);
  return { session: actorKey, rawSession, role, id: `${actorKey}:${role}` };
}
