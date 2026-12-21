import { finderUpdate } from "@/lib/db/claim-flow";
import { recordAudit } from "@/lib/domain/audit";
import { withIdempotency } from "@/lib/domain/idempotency";
import type { ItemResponse } from "@/types/api";
import { json, respond } from "../../_http";
import { actor } from "../../_session";
import { choice, readObject } from "../../_validation";

export const runtime = "nodejs";

export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async ({ requestId }) => {
    const viewer = await actor(request, "finder");
    const claimId = (await params).id;
    const input = await readObject(request);
    const action = choice(input.action, ["approve", "reject", "handed"], "认领操作");

    const result = await withIdempotency<ItemResponse>(
      request,
      `claims:patch:${viewer.id}:${claimId}`,
      { claimId, action },
      async (idempotency) => {
        const updated = await finderUpdate(claimId, action, viewer.id, {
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
  }, request);
}
