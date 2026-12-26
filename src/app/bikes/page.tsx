import { BikesHub } from "@/components/bikes-hub";

export const metadata = { title: "停放与车辆档案 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function BikesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = tab === "archive" || tab === "violations" ? tab : "zones";
  return <BikesHub initialTab={initialTab} />;
}
