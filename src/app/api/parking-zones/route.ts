import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";
import { json, respond } from "../_http";

export const runtime = "nodejs";

export function GET(request: Request): Promise<Response> {
  return respond(async () => {
    const db = await readDatabase();
    const zones = computeParkingZoneStats(db.items, db.bikes, db.violations);
    return json({ zones });
  }, request);
}
