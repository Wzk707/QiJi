import { redirect } from "next/navigation";
import { BikesHub } from "@/components/bikes-hub";

export const metadata = { title: "停放治理 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function BikesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab === "archive") redirect("/archive");
  const initialTab = tab === "zombies" || tab === "zones" ? tab : "violations";
  return <BikesHub initialTab={initialTab} />;
}
