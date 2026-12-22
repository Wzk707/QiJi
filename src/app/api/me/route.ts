import { myCampus } from "@/lib/db/claim-flow";
import { json, respond } from "../_http";
import { actor } from "../_session";

export const runtime = "nodejs";

export function GET(request: Request) {
  return respond(async () => {
    const viewer = await actor(request);
    return json(await myCampus(viewer.id, viewer.role));
  });
}
