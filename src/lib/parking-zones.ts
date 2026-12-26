import type { CampusLocation, CampusPlaceId, CampusZone, StoredItem } from "@/types/api";
import type { BikeProfile, ParkingViolation, ParkingZoneStat } from "@/types/bike";

interface ParkingZoneDef {
  id: string;
  zone: CampusZone;
  name: string;
  campusPlaceId: CampusPlaceId;
  location: CampusLocation;
  capacity: number;
  baseOccupied: number;
}

export const PARKING_ZONES: readonly ParkingZoneDef[] = [
  { id: "pz-library", zone: "中区", name: "李文正图书馆东侧停放区", campusPlaceId: "library", location: "图书馆", capacity: 160, baseOccupied: 132 },
  { id: "pz-central-dining", zone: "中区", name: "中11楼食堂南侧停放区", campusPlaceId: "weizhuang-dining", location: "食堂", capacity: 140, baseOccupied: 118 },
  { id: "pz-hongwen", zone: "中区", name: "弘文楼楼下非机动车区", campusPlaceId: "hongwen", location: "教学楼", capacity: 120, baseOccupied: 86 },
  { id: "pz-central-field", zone: "中区", name: "中区大操场西侧停放区", campusPlaceId: "central-field", location: "操场", capacity: 90, baseOccupied: 42 },
  { id: "pz-weizhuang-dorm", zone: "中区", name: "渭庄宿舍区南排棚区", campusPlaceId: "weizhuang-10", location: "宿舍区", capacity: 180, baseOccupied: 128 },
  { id: "pz-engineering", zone: "西区", name: "西1楼（机电楼）西侧停放区", campusPlaceId: "engineering", location: "教学楼", capacity: 110, baseOccupied: 79 },
  { id: "pz-west-dining", zone: "西区", name: "西区食堂北侧停放区", campusPlaceId: "linlu-dining", location: "食堂", capacity: 100, baseOccupied: 84 },
  { id: "pz-linlu-dorm", zone: "西区", name: "林庐宿舍区集中停放棚", campusPlaceId: "linlu-8", location: "宿舍区", capacity: 160, baseOccupied: 105 },
  { id: "pz-east-dining", zone: "东区", name: "东区食堂门口停放区", campusPlaceId: "east-dining", location: "食堂", capacity: 110, baseOccupied: 74 },
  { id: "pz-east-gym", zone: "东区", name: "紫霄体育馆东侧停放区", campusPlaceId: "east-gym", location: "操场", capacity: 80, baseOccupied: 31 },
  { id: "pz-qinyuan-dorm", zone: "东区", name: "沁园宿舍区非机动车棚", campusPlaceId: "qinyuan-11", location: "宿舍区", capacity: 150, baseOccupied: 98 },
  { id: "pz-east-medicine", zone: "东区", name: "基础医学院教学楼南侧停放区", campusPlaceId: "east-medicine", location: "教学楼", capacity: 90, baseOccupied: 52 },
];

export function computeParkingZoneStats(
  items: StoredItem[],
  bikes: BikeProfile[] = [],
  violations: ParkingViolation[] = [],
): ParkingZoneStat[] {
  return PARKING_ZONES.map((def) => {
    const bikeAdd = bikes.filter((b) => b.parkingZoneId === def.campusPlaceId).length;
    const foundAdd = items.filter(
      ({ item }) => item.type === "found" && item.status !== "resolved" && item.campusPlaceId === def.campusPlaceId,
    ).length;
    const violationAdd = violations.filter(
      (v) => v.status === "pending" && v.campusPlaceId === def.campusPlaceId,
    ).length * 2;
    const occupied = Math.min(def.capacity, def.baseOccupied + bikeAdd + foundAdd + violationAdd);
    const occupancyRate = Math.round((100 * occupied) / def.capacity);
    const crowdLevel: ParkingZoneStat["crowdLevel"] =
      occupancyRate >= 82 ? "紧张" : occupancyRate >= 58 ? "适中" : "宽松";
    return {
      id: def.id,
      zone: def.zone,
      name: def.name,
      campusPlaceId: def.campusPlaceId,
      location: def.location,
      capacity: def.capacity,
      occupied,
      occupancyRate,
      crowdLevel,
    };
  });
}

export function maskFrameNumber(frameNumber: string): string {
  const clean = frameNumber.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}
