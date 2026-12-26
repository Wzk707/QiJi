import { cosine, calibratedScore, hasEmbedding } from "@/lib/ai/embedding";
import type { BikeProfile } from "@/types/bike";
import type { StoredRelocation } from "@/types/relocation";
import type { ServiceRow } from "@/types/service";
import { campusDate } from "@/types/relocation";

export function moveAlerts(bikes:BikeProfile[], batches:StoredRelocation[]):ServiceRow[]{
  const rows:ServiceRow[]=[];
  for(const batch of batches){
    if(batch.ended) continue;
    for(const bike of bikes){
      if(bike.ownerId.startsWith("demo:")) continue;
      const verified=batch.bikeIds?.includes(bike.id);
      const reference=bike.sceneVector;
      if(!verified){
        if(batch.withdrawn || !hasEmbedding(reference) || batch.placeId!==bike.parkingZoneId ||
          Date.parse(batch.movedAt)<Math.max(Date.parse(bike.createdAt),Date.now()-90*86400000)) continue;
        if(!batch.vectors.some(v=>hasEmbedding(v)&&calibratedScore(cosine(reference,v),"same")>=85)) continue;
      }
      rows.push({title:bike.brand+" · "+(batch.withdrawn?"迁移公告已撤回":verified?"已关联迁移工单":"常停点出现相似车辆，请核对照片"),
        detail:campusDate(batch.movedAt).replace("T"," ")+" · "+(batch.withdrawn?"请联系校园管理部门":batch.destination),
        href:batch.withdrawn?undefined:"/moves/"+batch.id});
    }
  }
  return rows;
}
