import { campusPlace } from "./api";

export interface Batch {
  placeId: string;
  detail: string;
  destination: string;
  count: number;
  reason: string;
  movedAt: string;
}
export interface Relocation extends Batch { id:string; publishedAt:string; updatedAt?:string; withdrawn?:boolean; ended?:boolean }
export interface StoredRelocation extends Relocation {
  ticketIds?:string[];
  bikeIds?:string[];
  history?:{at:string;action:string;destination:string;reason:string;count:number}[];
  before: string[];
  after: string[];
  vectors: (number[] | null)[];
}
export function source(batch:Batch) {
  return [campusPlace(batch.placeId)?.label, batch.detail].filter(Boolean).join(" · ");
}
export function campusDate(date:string) {
  return new Date(Date.parse(date)+8*3600000).toISOString().slice(0,16);
}
export function announcement(batch:Batch) {
  return campusDate(batch.movedAt).replace("T"," ")+"，因"+batch.reason+"，已将"+source(batch)+"的 "+batch.count+" 辆自行车移至"+batch.destination+"。请车主核对现场照片，按现场规定自行取车。如有争议，请联系校园管理部门。";
}
export function summary({id,placeId,detail,destination,count,reason,movedAt,publishedAt,updatedAt,ended,withdrawn}:Relocation):Relocation {
  return {id,placeId,detail,destination,count,reason,movedAt,publishedAt,updatedAt,ended,withdrawn};
}
