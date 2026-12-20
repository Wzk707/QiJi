import { applyClaim, readClaim } from "@/lib/db/claim-flow";
import type { ClaimInput } from "@/types/claim";
import { json, respond } from "../_http";
import { actor } from "../_session";
import { choice, invalid, readObject, requiredString } from "../_validation";

export const runtime = "nodejs";

export function GET(request: Request) {
  return respond(async () => {
    const viewer = await actor(request, "loser");
    const itemId = requiredString(new URL(request.url).searchParams.get("itemId") ?? undefined, "物品 ID", 80);
    return json(await readClaim(itemId, viewer.id));
  });
}

export function POST(request: Request) {
  return respond(async () => {
    const viewer = await actor(request, "loser");
    const body = await readObject(request);
    const itemId = requiredString(body.itemId, "物品 ID", 80);
    const action = choice(body.action, ["start", "answer", "manual", "note", "received"], "认领操作");
    let input: ClaimInput;
    switch (action) {
      case "answer": {
        if (body.number !== 1 && body.number !== 2 && body.number !== 3) invalid("请按顺序回答。");
        input = { action, itemId, number: body.number, round: requiredString(body.round, "核验编号", 36),
          answer: requiredString(body.answer, "回答", 240) };
        break;
      }
      case "manual":
        input = { action, itemId, evidence: requiredString(body.evidence, "补充说明", 600) };
        break;
      case "note":
        input = { action, itemId, note: requiredString(body.note, "交接留言", 200) };
        break;
      default:
        input = { action, itemId };
    }
    return json(await applyClaim(input, viewer.id, viewer.session));
  });
}
