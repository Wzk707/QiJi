import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";
import { json, respond } from "../_http";

export const runtime = "nodejs";

export function GET() {
  return respond(async () => {
    const { items, bikes = [], violations = [] } = await readDatabase();
    return json({ zones: computeParkingZoneStats(items, bikes, violations) });
  });
}
