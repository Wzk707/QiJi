import { applyClaim, readClaim } from "@/lib/db/claim-flow";
import { recordAudit } from "@/lib/domain/audit";
import { withIdempotency } from "@/lib/domain/idempotency";
import type { ClaimInput, ClaimProgress } from "@/types/claim";
import { json, respond } from "../_http";
import { rateLimited } from "../_rate-limit";
import { actor } from "../_session";
import { choice, invalid, optionalString, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

export function GET(request: Request) {
  return respond(async () => {
    const viewer = await actor(request, "loser");
    const itemId = requiredString(new URL(request.url).searchParams.get("itemId") ?? undefined, "物品 ID", 80);
    return json(await readClaim(itemId, viewer.id));
  }, request);
}

export function POST(request: Request) {
  return rateLimited(request, async ({ requestId }) => {
    const viewer = await actor(request, "loser");
    const body = await readObject(request);
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const action = choice(body.action, ["submit", "contact", "reply", "note", "received"], "认领操作");
    let input: ClaimInput;
    switch (action) {
      case "contact":
      case "submit": {
        const contactInfo = requiredString(body.contactInfo, "私密联系方式", 25);
        if (!/^(?:1\d{10}|[A-Za-z][A-Za-z0-9_-]{5,19})$/u.test(contactInfo)) invalid("请输入有效手机号或微信号。");
        input = action === "contact" ? { action, itemId, contactInfo } : { action, itemId, evidence: requiredString(body.evidence, "归属描述", 600), lostItemId: optionalString(body.lostItemId, "寻车启事", 80), contactInfo };
        break;
      }
      case "reply":
        input = { action, itemId, reply: requiredString(body.reply, "回复", 600), roundId: requiredString(body.roundId, "追问编号", 36) };
        break;
      case "note":
        input = { action, itemId, note: requiredString(body.note, "交接留言", 200) };
        break;
      default:
        input = { action, itemId };
    }

    const result = await withIdempotency<ClaimProgress>(
      request,
      `claims:review-v2:post:${viewer.id}`,
      input,
      async (idempotency) => {
        const progress = await applyClaim(input, viewer.id, viewer.session, {
          afterWriteLocked: (engine, committed) => idempotency.commitInTx(engine, 200, committed),
        });
        recordAudit({
          requestId,
          actorId: viewer.id,
          actorRole: viewer.role,
          action: `claim.${action}`,
          resourceType: "item",
          resourceId: itemId,
          outcome: "success",
          metadata: { phase: progress.phase, itemStatus: progress.itemStatus },
        });
        return { status: 200, body: progress };
      },
    );

    return json(
      result.body,
      result.status,
      result.replayed ? { "X-Idempotent-Replay": "true" } : undefined,
    );
  }, { group: "claim", sessionLimit: 40, ipLimit: 160 });
}
