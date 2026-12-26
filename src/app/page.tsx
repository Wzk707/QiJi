import { HomeWorkbench } from "@/components/home-workbench";
import { seedZombies } from "@/lib/db/seed";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { items, bikes = [], violations = [], zombies: storedZombies } = await readDatabase();
  const zombies = storedZombies?.length ? storedZombies : seedZombies();
  const zones = computeParkingZoneStats(items, bikes, violations);
  const pendingMoveRequests = bikes.reduce(
    (sum, b) => sum + (b.messages ?? []).filter((m) => m.kind === "move_request" && m.status !== "handled").length,
    0,
  );
  return (
    <HomeWorkbench
      registeredCount={bikes.length}
      pendingMoveRequests={pendingMoveRequests}
      zones={zones}
      violations={violations}
      zombies={zombies}
    />
  );
}
