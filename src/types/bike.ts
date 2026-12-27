import type { CampusLocation, CampusPlaceId, CampusZone, ItemCategory } from "./api";

export const VIOLATION_TYPES = ["堵通道", "占消防位", "未入线", "长期占位"] as const;
export type ViolationType = (typeof VIOLATION_TYPES)[number];

export const ZOMBIE_STAGES = ["reported", "public_notice", "impounded", "cleared"] as const;
export type ZombieStage = (typeof ZOMBIE_STAGES)[number];

export interface BikeMessage {
  id: string;
  content: string;
  kind?: "move_request" | "reminder";
  status?: "pending" | "handled" | "admin_closed";
  violationId?: string;
  handledAt?: string;
  createdAt: string;
}

export interface BikeProfile {
  sceneVector?: number[];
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
  createdAt: string;
}

export interface OwnerBikeProfile extends Omit<BikeProfile, "ownerId" | "frameNumber" | "sceneVector"> {
  sceneReady?:boolean;
  maskedFrameNumber: string;
}

export interface CreateBikeInput {
  matchScenes?:boolean;
  brand: string;
  vehicleType: ItemCategory;
  color: string;
  imageUrl?: string;
  frameNumber: string;
  parkingZoneId?: CampusPlaceId;
}

export interface PatrolEvent {
  action: "claim" | "release" | "finish";
  at: string;
  operator: string;
  batch: string;
  note?: string;
}

export interface ParkingViolation {
  patrol?: PatrolEvent[];
  photoVector?: number[];
  separateIds?:string[];
  reports?: ParkingViolation[];

  id: string;
  reporterId: string;
  campusPlaceId?: CampusPlaceId;
  locationLabel: string;
  violationType: ViolationType;
  description?: string;
  imageUrl?: string;
  status: "pending" | "notified" | "resolved";
  linkedBikeId?: string;
  notifiedAt?: string;
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type PublicViolation = Omit<ParkingViolation, "patrol" | "reporterId" | "photoVector" | "reports" | "separateIds"> & { reportCount?: number };

export interface CreateViolationInput {
  campusPlaceId?: CampusPlaceId;
  locationLabel?: string;
  violationType: ViolationType;
  description?: string;
  imageUrl?: string;
}

export interface ZombieBike {
  earlyTransfer?: { reason:string; at:string; operator:string };
  id: string;
  title: string;
  campusPlaceId?: CampusPlaceId;
  locationLabel: string;
  description?: string;
  imageUrl?: string;
  stage: ZombieStage;
  noticeUntil?: string;
  reporterId: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicZombie = Omit<ZombieBike, "reporterId" | "earlyTransfer">;

export interface CreateZombieInput {
  title: string;
  campusPlaceId?: CampusPlaceId;
  locationLabel?: string;
  description?: string;
  imageUrl?: string;
}

export interface ViolationAnalysisResult {
  violationType: ViolationType;
  description: string;
  usedMock: boolean;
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
  totalViolationsCount: number;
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
