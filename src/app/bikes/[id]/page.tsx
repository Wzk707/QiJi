import { notFound } from "next/navigation";
import { BikePublicView } from "@/components/bike-public-view";
import { readDatabase } from "@/lib/db/store";
import type { PublicBikeProfile } from "@/types/bike";

export const metadata = { title: "车辆公开档案 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function BikePublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { bikes = [] } = await readDatabase();
  const bike = bikes.find((entry) => entry.id === id);
  if (!bike) notFound();

  // Strictly public fields only: NEVER include frameNumber, ownerId, contact, or messages.
  const pub: PublicBikeProfile = {
    id: bike.id,
    brand: bike.brand,
    vehicleType: bike.vehicleType,
    color: bike.color,
    imageUrl: bike.imageUrl,
    parkingZoneLabel: bike.parkingZoneLabel,
    createdAt: bike.createdAt,
  };
  return <BikePublicView bike={pub} />;
}
