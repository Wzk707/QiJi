import type { PatrolEvent, PublicViolation } from "./bike";

export function expiredClaim(event: Pick<PatrolEvent,"action"|"at"> | undefined, now:number) {
  return event?.action==="claim" && now-Date.parse(event.at)>=86400000;
}

export type DispatchTicket = Pick<PublicViolation, "id" | "locationLabel" | "violationType" | "status" | "createdAt" | "linkedBikeId" | "campusPlaceId"> & {
  mine: boolean;
  history: (Omit<PatrolEvent,"operator"> & { staff:string })[];
};

export type ActivityKind = "登记" | "违停" | "挪车" | "迁移";
export type ActivityStep = {at:string; title:string; kind:ActivityKind};
export type Activity = {id:string; at:string; title:string; steps:ActivityStep[]};
export type HistoryPage = {events:Activity[]; total:number};

export type FleetRecord = {
  id: string;
  name: string;
  hasPhoto:boolean;
  photoPath?:string;
  ownerCode: string;
  student?: {name:string; department:string; number:string};
  pending: number;
  counts: Record<ActivityKind,number>;
  events: Activity[];
  total: number;
  transferred: boolean;
};

export type Operations = {
  now: number;
  tickets: DispatchTicket[];
  fleet: FleetRecord[];
  moves: { at: string; count: number }[];
};
