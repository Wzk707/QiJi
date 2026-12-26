import { HomeWorkbench } from "@/components/home-workbench";
import { publicItem } from "@/lib/db/public-item";
import { seedSharedBikes } from "@/lib/db/seed";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { items, bikes = [], violations = [], sharedBikes } = await readDatabase();
  const pool = sharedBikes?.length ? sharedBikes : seedSharedBikes();
  const zones = computeParkingZoneStats(items, bikes, violations, pool);
  const recentItems = items
    .map(publicItem)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, 8);
  return <HomeWorkbench zones={zones} sharedBikes={pool} recentItems={recentItems} />;
}
