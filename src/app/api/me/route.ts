import { moveAlerts } from "@/lib/db/move-alerts";
import { actor } from "../_session";
import { json, respond } from "../_http";
import { readDatabase } from "@/lib/db/store";

export function GET(request: Request) {
  return respond(async () => {
    const viewer = await actor(request);
    const { relocations=[], bikes = [], violations = [] } = await readDatabase();
    const mine = bikes.filter(b=>b.ownerId===viewer.session+":loser" || b.id==="demo-bike-giant-01");
    const pending = mine.flatMap(b=>b.messages).filter(m=>m.kind==="move_request" && (!m.status||m.status==="pending"));
    const reports = violations.flatMap(v=>[v,...(v.reports??[])]).filter(v=>v.reporterId===viewer.session+":loser"||v.reporterId===viewer.session+":finder");
    return json({alerts:moveAlerts(mine,relocations),bikeCount:mine.length,pendingMoves:pending.length,reportCount:reports.length});
  },request);
}
