import { finderUpdate } from "@/lib/db/claim-flow";
import { json, respond } from "../../_http";
import { actor } from "../../_session";
import { choice, readObject } from "../../_validation";

export const runtime = "nodejs";

export function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const viewer = await actor(request, "finder");
    const input = await readObject(request);
    const action = choice(input.action, ["approve", "reject", "handed"], "认领操作");
    return json(await finderUpdate((await params).id, action, viewer.id));
  });
}
