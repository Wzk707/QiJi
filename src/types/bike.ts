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
  frameNumber: string; // Private, NEVER returned by public endpoint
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

export interface OwnerBikeProfile extends Omit<BikeProfile, "ownerId" | "frameNumber"> {
  maskedFrameNumber: string;
}

export interface CreateBikeInput {
  brand: string;
  vehicleType: ItemCategory;
  color: string;
  imageUrl?: string;
  frameNumber: string;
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
  lat: number;
  lng: number;
  capacity: number;
  occupied: number;
  occupancyRate: number;
  crowdLevel: "宽松" | "适中" | "紧张";
  registeredCount: number;
  availableSharedCount: number;
  pendingViolationsCount: number;
  openReportsCount: number;
}

export type SharedBikeType = "自行车";
export type SharedBikeStatus = "available" | "borrowed" | "maintenance";

export interface SharedBike {
  id: string;
  code: string;
  label: string;
  vehicleType: SharedBikeType;
  color: string;
  parkingZoneId: CampusPlaceId;
  parkingZoneLabel: string;
  status: SharedBikeStatus;
  currentBorrowerId?: string;
  borrowedAt?: string;
}

export interface BorrowRecord {
  id: string;
  bikeId: string;
  bikeCode: string;
  bikeLabel: string;
  vehicleType: SharedBikeType;
  borrowerId: string;
  fromZoneId: CampusPlaceId;
  fromZoneLabel: string;
  toZoneId?: CampusPlaceId;
  toZoneLabel?: string;
  borrowedAt: string;
  returnedAt?: string;
  status: "active" | "returned";
}
