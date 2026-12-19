import { resetDatabase } from "@/lib/db/store";
import { ApiError, json, respond } from "../../_http";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    if (request.headers.get("x-demo-role") !== "admin") {
      throw new ApiError(403, "admin_required", "请切换到管理员演示身份后再重置。");
    }
    return json(await resetDatabase());
  });
}
