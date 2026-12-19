import { ItemDetail } from "@/components/item-detail";

export const metadata = {
  title: "物品详情 · 智寻校园",
};

export default async function ItemDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItemDetail key={id} id={id} />;
}
