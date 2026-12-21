import { ItemDetail } from "@/components/item-detail";
import { notFound } from "next/navigation";
import { readDatabase } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "物品详情 · 智寻校园",
};

export default async function ItemDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { items } = await readDatabase();
  const initialItem = items.find(({ item }) => item.id === id)?.item;
  if (!initialItem) notFound();
  return <ItemDetail key={id} id={id} initialItem={initialItem} />;
}
