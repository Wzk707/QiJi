import { campusPlace } from "@/types/api";
import { VIOLATION_TYPES } from "@/types/bike";
import { redirect } from "next/navigation";
import { BikesHub } from "@/components/bikes-hub";

export const metadata = { title: "停放治理 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function BikesPage({
  searchParams,
}: {
  searchParams: Promise<{ since?:string; filter?:string; tab?: string; report?: string; place?: string; kind?: string; note?: string }>;
}) {
  const { since, filter, tab, report, place, kind, note } = await searchParams;
  if (tab === "archive") redirect("/archive");
  const initialTab = tab === "zombies" || tab === "zones" ? tab : "violations";
  const draft = report === "1" ? {place: campusPlace(place)?.id, type: VIOLATION_TYPES.find(t=>t===kind), description: typeof note === "string" ? note.slice(0,260) : ""} : undefined;
  const location = !draft && initialTab==="violations" ? campusPlace(place)?.id : undefined;
  const from = location && typeof since==="string" && /^[0-9]{13}$/.test(since) ? Number(since) : undefined;
  return <BikesHub location={location} since={from} key={JSON.stringify([initialTab,draft,filter,location,from])} filter={filter} initialTab={initialTab} draft={draft} />;
}
