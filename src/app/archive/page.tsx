export const dynamic="force-dynamic";
import type { Metadata } from "next";
import { BikeArchiveHub } from "@/components/bike-archive-hub";

export const metadata: Metadata = { title: "车辆档案 · 骑迹" };

export default async function ArchivePage({searchParams}:{searchParams:Promise<{register?:string}>}) {
  const register = (await searchParams).register==="1";
  return <BikeArchiveHub key={String(register)} register={register}/>;
}
