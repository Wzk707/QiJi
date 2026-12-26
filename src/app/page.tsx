import { moveAlerts } from "@/lib/db/move-alerts";
import { demoSession, isDemoModeEnabled, sessionActorKey } from "@/app/api/_session";
import { HomeWorkbench } from "@/components/home-workbench";
import { publicViolation, publicZombie } from "@/lib/db/public-governance";
import { readDatabase } from "@/lib/db/store";
import { computeParkingZoneStats } from "@/lib/parking-zones";

export const dynamic = "force-dynamic";

async function loadSnapshot() {
  const data = await readDatabase();
  return { ...data, now: Date.now() };
}

export default async function Home() {
  const [{ now, items, relocations=[], bikes = [], violations = [], zombies = [] }, rawSession] = await Promise.all([
    loadSnapshot(),
    demoSession(),
  ]);
  const zones = computeParkingZoneStats(items, bikes, violations);
  const demoMode = isDemoModeEnabled();

  // Scope student pending move-request count strictly to bikes visible to THIS session (matching /archive).
  const ownerKey = rawSession ? `${sessionActorKey(rawSession)}:loser` : undefined;
  const studentBikes = ownerKey
    ? bikes.filter((b) => b.ownerId === ownerKey || b.id === "demo-bike-giant-01")
    : bikes.filter((b) => b.id === "demo-bike-giant-01");
  const isPendingMove = (m: { kind?: string; status?: string }) =>
    m.kind === "move_request" && (!m.status || m.status === "pending");
  const myPendingMoveRequests = studentBikes.reduce(
    (sum, b) => sum + (b.messages ?? []).filter(isPendingMove).length,
    0,
  );
  const campusPendingMoveRequests = bikes.reduce(
    (sum, b) => sum + (b.messages ?? []).filter(isPendingMove).length,
    0,
  );

  return (
    <HomeWorkbench
      now={now}
      alertCount={ownerKey?moveAlerts(studentBikes,relocations).length:0}
      demoMode={demoMode}
      registeredCount={bikes.length}
      myPendingMoveRequests={myPendingMoveRequests}
      campusPendingMoveRequests={campusPendingMoveRequests}
      zones={zones}
      violations={violations.map(publicViolation)}
      zombies={zombies.map(publicZombie)}
    />
  );
}
