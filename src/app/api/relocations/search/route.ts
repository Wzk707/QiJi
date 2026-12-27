import { readDatabase } from "@/lib/db/store";
import { calibratedScore, cosine, embed, hasEmbedding } from "@/lib/ai/embedding";
import { summary } from "@/types/relocation";
import { actor } from "../../_session";
import { json } from "../../_http";
import { rateLimited } from "../../_rate-limit";
import { IMAGE_JSON_LIMIT, imageDataUrl, readObject, requiredString } from "../../_validation";

export function POST(request:Request) {
  return rateLimited(request,async()=>{
    await actor(request);
    const image = imageDataUrl(requiredString((await readObject(request,IMAGE_JSON_LIMIT)).image,"照片",IMAGE_JSON_LIMIT));
    const batches = ((await readDatabase()).relocations??[]).filter(b=>!b.withdrawn&&!b.ended&&Date.parse(b.movedAt)>=Date.now()-90*86400000);
    const indexed = batches.filter(b=>b.vectors.some(hasEmbedding));
    const query = indexed.length && process.env.DASHSCOPE_API_KEY?.trim() ? await embed({image}) : undefined;
    const results = batches.flatMap(batch=>{
      const scores = [...batch.before,...batch.after].map((photo,i)=>{
        const vector = batch.vectors[i];
        if(photo===image) return 98;
        return query && vector && hasEmbedding(vector) ? calibratedScore(cosine(query,vector),"same") : 0;
      });
      const score = Math.max(...scores);
      return score>=60 ? [{...summary(batch),score,index:scores.indexOf(score)}] : [];
    }).sort((a,b)=>b.score-a.score).slice(0,5);
    return json({results,online:Boolean(query),indexed:indexed.length,total:batches.length});
  },{group:"relocation-photo"});
}
