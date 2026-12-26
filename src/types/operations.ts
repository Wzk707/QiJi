import type { PatrolEvent, PublicViolation } from "./bike";

export function expiredClaim(event: Pick<PatrolEvent,"action"|"at"> | undefined, now:number) {
  return event?.action==="claim" && now-Date.parse(event.at)>=86400000;
}

export type DispatchTicket = Pick<PublicViolation, "id" | "locationLabel" | "violationType" | "status" | "createdAt" | "linkedBikeId" | "campusPlaceId"> & {
  mine: boolean;
  history: Omit<PatrolEvent,"operator">[];
};

export type FleetRecord = {
  id: string;
  name: string;
  ownerCode: string;
  student?: {name:string; department:string; number:string};
  pending: number;
  zone: string;
  events: { at: string; title: string }[];
};

export type Operations = {
  now: number;
  tickets: DispatchTicket[];
  fleet: FleetRecord[];
  moves: { at: string; count: number }[];
};
