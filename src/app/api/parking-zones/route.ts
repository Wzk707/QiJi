import { readDatabase } from "@/lib/db/store";
import { seedSharedBikes } from "@/lib/db/seed";
import { computeParkingZoneStats } from "@/lib/parking-zones";
import { json, respond } from "../_http";

export const runtime = "nodejs";

export function GET() {
  return respond(async () => {
    const { items, bikes = [], violations = [], sharedBikes } = await readDatabase();
    const pool = sharedBikes?.length ? sharedBikes : seedSharedBikes();
    return json({ zones: computeParkingZoneStats(items, bikes, violations, pool) });
  });
}
