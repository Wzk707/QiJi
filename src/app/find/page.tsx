import type { Metadata } from "next";
import Link from "next/link";
import { CampusBoard } from "@/components/campus-board";
import { publicItem } from "@/lib/db/public-item";
import { readDatabase } from "@/lib/db/store";
import { CAMPUS_PLACES, type CampusPlaceId, type ItemsQuery } from "@/types/api";

export const metadata: Metadata = { title: "AI 找车 · 骑迹" };
export const dynamic = "force-dynamic";

export default async function FindPage({
  searchParams,
}: {
  searchParams: Promise<{ campusPlaceId?: string; q?: string }>;
}) {
  const params = await searchParams;
  const place = CAMPUS_PLACES.find((entry) => entry.id === params.campusPlaceId)?.id as CampusPlaceId | undefined;
  const queryText = params.q?.trim() || undefined;
  const { items } = await readDatabase();
  const publicItems = items.map(publicItem).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const initialQuery: ItemsQuery = {
    ...(place ? { campusPlaceId: place } : {}),
    ...(queryText ? { q: queryText } : {}),
  };
  const filtered = publicItems.filter((item) => {
    if (place && item.campusPlaceId !== place) return false;
    if (queryText) {
      const hay = `${item.title} ${item.description} ${item.location} ${item.locationDetail ?? ""} ${item.color ?? ""}`.toLowerCase();
      return hay.includes(queryText.toLowerCase());
    }
    return true;
  });

  return (
    <div className="space-y-0">
      <div className="border-b border-white/10 bg-[#0e223d]">
        <div className="campus-width flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-white/85">
          <span>支持文字 / 拍照跨模态找车</span>
          <div className="flex items-center gap-2">
            <Link href="/agent" className="rounded-md bg-white/12 px-2.5 py-1 font-semibold hover:bg-white/20">小智助手</Link>
            <Link href="/publish" className="rounded-md bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-500">+ 发布寻车/无主车</Link>
          </div>
        </div>
      </div>
      <CampusBoard
        initialQuery={initialQuery}
        initialData={{ items: filtered, total: filtered.length }}
      />
    </div>
  );
}
