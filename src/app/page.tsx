import { demoSession, sessionActorKey } from "@/app/api/_session";
import { HomeWorkbench } from "@/components/home-workbench";
import { publicViolation, publicZombie } from "@/lib/db/public-governance";
import { seedZombies } from "@/lib/db/seed";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [{ items, bikes = [], violations = [], zombies: storedZombies }, rawSession] = await Promise.all([
    readDatabase(),
    demoSession(),
  ]);
  const zombies = storedZombies?.length ? storedZombies : seedZombies();
  const zones = computeParkingZoneStats(items, bikes, violations);

  // Scope student pending move-request count strictly to bikes visible to THIS session (matching /archive).
  const ownerKey = rawSession ? `${sessionActorKey(rawSession)}:loser` : undefined;
  const studentBikes = ownerKey
    ? bikes.filter((b) => b.ownerId === ownerKey || b.id === "demo-bike-giant-01")
    : bikes.filter((b) => b.id === "demo-bike-giant-01");
  const myPendingMoveRequests = studentBikes.reduce(
    (sum, b) => sum + (b.messages ?? []).filter((m) => m.kind === "move_request" && m.status !== "handled").length,
    0,
  );
  const campusPendingMoveRequests = bikes.reduce(
    (sum, b) => sum + (b.messages ?? []).filter((m) => m.kind === "move_request" && m.status !== "handled").length,
    0,
  );

  return (
    <HomeWorkbench
      registeredCount={bikes.length}
      myPendingMoveRequests={myPendingMoveRequests}
      campusPendingMoveRequests={campusPendingMoveRequests}
      zones={zones}
      violations={violations.map(publicViolation)}
      zombies={zombies.map(publicZombie)}
    />
  );
}
