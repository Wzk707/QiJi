import { readDatabase } from "@/lib/db/store";
import { summary } from "@/types/relocation";
import { Moves } from "@/components/moves";

export const metadata = {title:"车辆迁移公告 · 骑迹"};
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{place?:string;new?:string;photo?:string}>}) {
  const params = await searchParams;
  const notices = ((await readDatabase()).relocations??[]).filter(r=>!r.withdrawn).map(summary);
  return <Moves key={JSON.stringify(params)} notices={notices} place={params.place} compose={params.new==="1"} photo={params.photo==="1"}/>;
}
