import { resetDatabase } from "@/lib/db/store";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    const token = process.env.CAMPUS_RESET_TOKEN;
    if (!token || request.headers.get("x-campus-reset-token") !== token) {
      throw new ApiError(403, "admin_required", "请切换到管理员演示身份后再重置。");
    }
    return json(await resetDatabase());
  });
}
