import { updateDatabase } from "@/lib/db/store";
import { ApiError, json, respond } from "../../_http";
import { actor } from "../../_session";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export function PATCH(request: Request, context: Context): Promise<Response> {
  return respond(async () => {
    await actor(request, "admin");
    const { id } = await context.params;
    const updated = await updateDatabase((db) => {
      const target = (db.violations ?? []).find((v) => v.id === id);
      if (!target) throw new ApiError(404, "violation_not_found", "找不到这条违规停放记录。");
      if (target.status !== "resolved") {
        target.status = "resolved";
        target.resolvedAt = new Date().toISOString();
      }
      return target;
    });
    return json({ violation: updated });
  }, request);
}
