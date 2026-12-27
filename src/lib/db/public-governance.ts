import type { ParkingViolation, PublicViolation, PublicZombie, ZombieBike } from "@/types/bike";

// Strict field whitelists for public endpoints and SSR props: NEVER expose reporterId or session identifiers.
export function publicViolation(v: ParkingViolation): PublicViolation {
  return {
    id: v.id,
    reportCount: 1 + (v.reports?.length ?? 0),
    campusPlaceId: v.campusPlaceId,
    locationLabel: v.locationLabel,
    violationType: v.violationType,
    description: v.description,
    imageUrl: v.imageUrl,
    status: v.status,
    linkedBikeId: v.linkedBikeId,
    notifiedAt: v.notifiedAt,
    resolutionNote: v.resolutionNote,
    createdAt: v.createdAt,
    resolvedAt: v.resolvedAt,
  };
}

export function publicZombie(z: ZombieBike): PublicZombie {
  return {
    id: z.id,
    title: z.title,
    campusPlaceId: z.campusPlaceId,
    locationLabel: z.locationLabel,
    description: z.description,
    imageUrl: z.imageUrl,
    stage: z.stage,
    noticeUntil: z.noticeUntil,
    createdAt: z.createdAt,
    updatedAt: z.updatedAt,
  };
}
