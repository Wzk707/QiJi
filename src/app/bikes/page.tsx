import { campusPlace } from "@/types/api";
import { VIOLATION_TYPES } from "@/types/bike";
import { redirect } from "next/navigation";
import { BikesHub } from "@/components/bikes-hub";

export const metadata = { title: "停放治理 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function BikesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?:string; tab?: string; report?: string; place?: string; kind?: string; note?: string }>;
}) {
  const { filter, tab, report, place, kind, note } = await searchParams;
  if (tab === "archive") redirect("/archive");
  const initialTab = tab === "zombies" || tab === "zones" ? tab : "violations";
  const draft = report === "1" ? {place: campusPlace(place)?.id, type: VIOLATION_TYPES.find(t=>t===kind), description: typeof note === "string" ? note.slice(0,260) : ""} : undefined;
  return <BikesHub key={JSON.stringify([initialTab,draft,filter])} filter={filter} initialTab={initialTab} draft={draft} />;
}
