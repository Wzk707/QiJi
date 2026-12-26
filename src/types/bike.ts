import type { CampusLocation, CampusPlaceId, CampusZone, ItemCategory } from "./api";

export const VIOLATION_TYPES = ["堵通道", "占消防位", "长期占位"] as const;
export type ViolationType = (typeof VIOLATION_TYPES)[number];

export interface BikeMessage {
  id: string;
  content: string;
  createdAt: string;
}

export interface BikeProfile {
  id: string;
  ownerId: string;
  brand: string;
  vehicleType: ItemCategory;
  color: string;
  imageUrl?: string;
  frameNumber: string;
  parkingZoneId?: CampusPlaceId;
  parkingZoneLabel?: string;
  messages: BikeMessage[];
  createdAt: string;
}

export interface PublicBikeProfile {
  id: string;
  brand: string;
  vehicleType: ItemCategory;
  color: string;
  imageUrl?: string;
  parkingZoneLabel?: string;
  createdAt: string;
}

export interface OwnerBikeProfile extends PublicBikeProfile {
  maskedFrameNumber: string;
  parkingZoneId?: CampusPlaceId;
  messages: BikeMessage[];
}

export interface CreateBikeInput {
  brand: string;
  vehicleType: ItemCategory;
  color: string;
  frameNumber: string;
  imageUrl?: string;
  parkingZoneId?: CampusPlaceId;
}

export interface ParkingViolation {
  id: string;
  reporterId: string;
  campusPlaceId?: CampusPlaceId;
  locationLabel: string;
  violationType: ViolationType;
  description?: string;
  imageUrl?: string;
  status: "pending" | "resolved";
  createdAt: string;
  resolvedAt?: string;
}

export interface CreateViolationInput {
  campusPlaceId?: CampusPlaceId;
  locationLabel?: string;
  violationType: ViolationType;
  description?: string;
  imageUrl?: string;
}

export interface ParkingZoneStat {
  id: string;
  zone: CampusZone;
  name: string;
  campusPlaceId: CampusPlaceId;
  location: CampusLocation;
  capacity: number;
  occupied: number;
  occupancyRate: number;
  crowdLevel: "宽松" | "适中" | "紧张";
}
