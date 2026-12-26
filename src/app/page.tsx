import { HomeWorkbench } from "@/components/home-workbench";
import { publicItem } from "@/lib/db/public-item";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { items, bikes = [], violations = [] } = await readDatabase();
  const zones = computeParkingZoneStats(items, bikes, violations);
  const recentItems = items
    .map(publicItem)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, 10);
  return <HomeWorkbench zones={zones} recentItems={recentItems} />;
}
