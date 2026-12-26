import { isDemoModeEnabled } from "../api/_session";
export const dynamic="force-dynamic";
import type { Metadata } from "next";
import { BikeArchiveHub } from "@/components/bike-archive-hub";

export const metadata: Metadata = { title: "车辆档案 · 骑迹" };

export default function ArchivePage() {
  return <BikeArchiveHub demoMode={isDemoModeEnabled()}/>;
}
