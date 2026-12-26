import type { Metadata } from "next";
import { isDemoModeEnabled } from "@/app/api/_session";
import { MyCampusPage } from "@/components/my-campus";

export const metadata: Metadata = {
  title: "我的 · 骑迹",
};
export const dynamic = "force-dynamic";

export default function MePage() {
  return <MyCampusPage demoMode={isDemoModeEnabled()} />;
}
