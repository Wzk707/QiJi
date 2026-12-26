import type { CampusLocation, CampusPlaceId, CampusZone, StoredItem } from "@/types/api";
import type { BikeProfile, ParkingViolation, ParkingZoneStat, SharedBike } from "@/types/bike";

interface ParkingZoneDef {
  id: string;
  zone: CampusZone;
  name: string;
  campusPlaceId: CampusPlaceId;
  location: CampusLocation;
  capacity: number;
  lat: number;
  lng: number;
}

// Reference center of PTU Zixiao campus: 25.50911 N, 119.05391 E (West -> Central -> East).
// All counts below are computed STRICTLY from actual database records (no hardcoded occupancy baselines).
export const CAMPUS_MAP_CENTER: [number, number] = [25.50911, 119.05391];

export const CAMPUS_OPERATIONAL_BOUNDS: [number, number][] = [
  [25.5126, 119.0484],
  [25.5129, 119.0598],
  [25.5062, 119.0604],
  [25.5056, 119.0492],
];

export const PARKING_ZONES: readonly ParkingZoneDef[] = [
  { id: "pz-library", zone: "中区", name: "李文正图书馆东侧停放区", campusPlaceId: "library", location: "图书馆", capacity: 160, lat: 25.5098, lng: 119.0543 },
  { id: "pz-central-dining", zone: "中区", name: "中11楼食堂南侧停放区", campusPlaceId: "weizhuang-dining", location: "食堂", capacity: 140, lat: 25.5086, lng: 119.0535 },
  { id: "pz-hongwen", zone: "中区", name: "弘文楼楼下非机动车区", campusPlaceId: "hongwen", location: "教学楼", capacity: 120, lat: 25.5105, lng: 119.0531 },
  { id: "pz-central-field", zone: "中区", name: "中区大操场西侧停放区", campusPlaceId: "central-field", location: "操场", capacity: 90, lat: 25.5074, lng: 119.0528 },
  { id: "pz-weizhuang-dorm", zone: "中区", name: "渭庄宿舍区南排棚区", campusPlaceId: "weizhuang-10", location: "宿舍区", capacity: 180, lat: 25.5079, lng: 119.0549 },
  { id: "pz-engineering", zone: "西区", name: "西1楼（机电楼）西侧停放区", campusPlaceId: "engineering", location: "教学楼", capacity: 110, lat: 25.5101, lng: 119.0504 },
  { id: "pz-west-dining", zone: "西区", name: "西区食堂北侧停放区", campusPlaceId: "linlu-dining", location: "食堂", capacity: 100, lat: 25.5087, lng: 119.0501 },
  { id: "pz-linlu-dorm", zone: "西区", name: "林庐宿舍区集中停放棚", campusPlaceId: "linlu-8", location: "宿舍区", capacity: 160, lat: 25.5073, lng: 119.0509 },
  { id: "pz-east-dining", zone: "东区", name: "东区食堂门口停放区", campusPlaceId: "east-dining", location: "食堂", capacity: 110, lat: 25.5091, lng: 119.0574 },
  { id: "pz-east-gym", zone: "东区", name: "紫霄体育馆东侧停放区", campusPlaceId: "east-gym", location: "操场", capacity: 80, lat: 25.5075, lng: 119.0581 },
  { id: "pz-qinyuan-dorm", zone: "东区", name: "沁园宿舍区非机动车棚", campusPlaceId: "qinyuan-11", location: "宿舍区", capacity: 150, lat: 25.5106, lng: 119.0579 },
  { id: "pz-east-medicine", zone: "东区", name: "基础医学院教学楼南侧停放区", campusPlaceId: "east-medicine", location: "教学楼", capacity: 90, lat: 25.5114, lng: 119.0563 },
];

export function computeParkingZoneStats(
  items: StoredItem[],
  bikes: BikeProfile[] = [],
  violations: ParkingViolation[] = [],
  sharedBikes: SharedBike[] = [],
): ParkingZoneStat[] {
  return PARKING_ZONES.map((def) => {
    const registeredCount = bikes.filter((b) => b.parkingZoneId === def.campusPlaceId).length;
    const availableSharedCount = sharedBikes.filter(
      (b) => b.parkingZoneId === def.campusPlaceId && b.status === "available",
    ).length;
    const pendingViolationsCount = violations.filter(
      (v) => v.status !== "resolved" && v.campusPlaceId === def.campusPlaceId,
    ).length;
    const openReportsCount = items.filter(
      ({ item }) => item.campusPlaceId === def.campusPlaceId && item.status !== "resolved",
    ).length;

    // Strictly real count of platform records at this zone (no fabricated baseline).
    const occupied = registeredCount + availableSharedCount + openReportsCount;
    const occupancyRate = def.capacity > 0 ? Math.min(100, Math.round((occupied / def.capacity) * 100)) : 0;
    const crowdLevel: ParkingZoneStat["crowdLevel"] =
      pendingViolationsCount > 0 || occupancyRate >= 75 ? "紧张"
        : occupancyRate >= 35 || openReportsCount >= 2 ? "适中"
          : "宽松";

    return {
      id: def.id,
      zone: def.zone,
      name: def.name,
      campusPlaceId: def.campusPlaceId,
      location: def.location,
      lat: def.lat,
      lng: def.lng,
      capacity: def.capacity,
      occupied,
      occupancyRate,
      crowdLevel,
      registeredCount,
      availableSharedCount,
      pendingViolationsCount,
      openReportsCount,
    };
  });
}

export function maskFrameNumber(frameNumber: string): string {
  const clean = frameNumber.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}
