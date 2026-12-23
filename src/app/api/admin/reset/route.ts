import { resetDatabase } from "@/lib/db/store";
import { recordAudit } from "@/lib/domain/audit";
import { ApiError, json, respond } from "../../_http";
import { actor, hasAdminCredential } from "../../_session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request, "admin");
    if (!hasAdminCredential(request)) {
      recordAudit({
        requestId, actorId: viewer.id, actorRole: viewer.role,
        action: "admin.reset", resourceType: "database", resourceId: "campus", outcome: "denied",
      });
      throw new ApiError(403, "admin_required", "请切换到管理员演示身份后再重置。");
    }
    const result = await resetDatabase();
    recordAudit({
      requestId, actorId: viewer.id, actorRole: viewer.role,
      action: "admin.reset", resourceType: "database", resourceId: "campus", outcome: "success",
      metadata: { totalItems: result.totalItems },
    });
    return json(result);
  }, request);
}
