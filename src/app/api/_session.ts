import { cookies } from "next/headers";
import type { DemoRole } from "@/types/api";
import { ApiError } from "./_http";

export const DEMO_SESSION = "campus_demo";

export function hasAdminCredential(request: Request) {
  const token = process.env.CAMPUS_RESET_TOKEN;
  return Boolean(token?.trim() && request.headers.get("x-campus-reset-token") === token);
}

export async function demoSession() {
  const cookie = (await cookies()).get(DEMO_SESSION)?.value;
  return cookie && /^[0-9a-f]{64}$/.test(cookie) ? cookie : undefined;
}

export async function actor(request: Request, expected?: DemoRole) {
  const session = await demoSession();
  if (!session) throw new ApiError(401, "session_required", "请刷新页面开启演示会话。");
  const role = request.headers.get("x-demo-role") ?? "loser";
  if ((role !== "loser" && role !== "finder" && role !== "admin") || (expected && role !== expected)) {
    throw new ApiError(403, "role_required", "请切换到对应的演示身份。");
  }
  return { session, role, id: session + ":" + role };
}
