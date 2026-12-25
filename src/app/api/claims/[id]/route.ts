import { finderUpdate } from "@/lib/db/claim-flow";
import { recordAudit } from "@/lib/domain/audit";
import { withIdempotency } from "@/lib/domain/idempotency";
import type { FinderInput } from "@/types/claim";
import type { ItemResponse } from "@/types/api";
import { json } from "../../_http";
import { rateLimited } from "../../_rate-limit";
import { actor } from "../../_session";
import { choice, invalid, optionalString, readObject, requiredString } from "../../_validation";

export const runtime = "nodejs";

export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return rateLimited(request, async ({ requestId }) => {
    const viewer = await actor(request, "finder");
    const claimId = (await params).id;
    const input = await readObject(request);
    const action = choice(input.action, ["approve", "reject", "ask", "handed"], "认领操作");
    let command: FinderInput;
    if (action === "ask") command = { action, question: requiredString(input.question, "追问", 240) };
    else if (action === "handed") {
      const code = requiredString(input.code, "交接码", 4);
      if (!/^\d{4}$/u.test(code)) invalid("请输入四位数字交接码。");
      command = { action, code };
    } else if (action === "reject") command = { action, reason: optionalString(input.reason, "拒绝理由", 240) };
    else command = { action };

    const result = await withIdempotency<ItemResponse>(
      request,
      `claims:review-v2:patch:${viewer.id}:${claimId}`,
      { claimId, command },
      async (idempotency) => {
        const updated = await finderUpdate(claimId, command, viewer.id, {
          afterWriteLocked: (engine, committed) => idempotency.commitInTx(engine, 200, committed),
        });
        recordAudit({
          requestId,
          actorId: viewer.id,
          actorRole: viewer.role,
          action: `claim.finder_${action}`,
          resourceType: "claim",
          resourceId: claimId,
          outcome: "success",
          metadata: { itemId: updated.item.id, itemStatus: updated.item.status },
        });
        return { status: 200, body: updated };
      },
    );

    return json(
      result.body,
      result.status,
      result.replayed ? { "X-Idempotent-Replay": "true" } : undefined,
    );
  }, { group: "review", sessionLimit: 30, ipLimit: 120 });
}
