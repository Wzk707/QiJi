import Link from "next/link";
import { notFound } from "next/navigation";
import { readDatabase } from "@/lib/db/store";
import { ManageBatch } from "@/components/moves";
import { summary, source, campusDate } from "@/types/relocation";
import { BikePhoto } from "@/components/bike-photo";

export const dynamic = "force-dynamic";
export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  const batch = (await readDatabase()).relocations?.find(r=>r.id===id);
  if(!batch||batch.withdrawn) notFound();
  return <main id="campus-content" className="campus-width space-y-4 py-5">
    <Link href="/moves" className="text-sm font-semibold text-campus-brand">‹ 全部迁移公告</Link>
    <article className="campus-panel mt-4 space-y-4 p-5 [overflow-wrap:anywhere]">
      <h1 className="campus-page-title">{source(batch)}车辆迁移公告</h1>
      <p className="text-sm text-campus-muted">PTU 校园管理部门 · {campusDate(batch.publishedAt).replace("T"," ")} 发布</p>
      <ManageBatch batch={summary(batch)}/>
      {batch.updatedAt&&<p className="font-semibold text-campus-terra">{batch.ended?"公告已结束":"公告已更正"} · {campusDate(batch.updatedAt).replace("T"," ")}</p>}
      {!batch.ended&&<p className="text-lg font-semibold text-campus-brand">取车地点 · {batch.destination}</p>}
      <p className="leading-7">{batch.ended?"如有疑问，请联系校园管理部门。":campusDate(batch.movedAt).replace("T"," ")+" 迁移 · "+batch.count+" 辆 · "+batch.reason}</p>
      {[batch.before,batch.after].map((group,i)=><section key={i}>
        <h2 className="mb-2 font-semibold">{i?"迁移后":"迁移前"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">{group.map((url,n)=>
          <div key={n} id={"scene-"+(i?batch.before.length+n:n)} className="scroll-mt-24 rounded-lg target:ring-2 target:ring-campus-brand">
            <BikePhoto src={url} width={1000} height={750} className="h-auto w-full rounded-lg" alt={(i?"迁移后":"迁移前")+"现场照片 "+(n+1)} />
          </div>)}</div>
      </section>)}
    </article>
  </main>;
}
