import type { Metadata } from "next";
import { CampusSearch } from "@/components/campus-search";

export const metadata: Metadata = { title: "搜索 · 智寻校园" };

type SearchSearchParams = {
  q?: string;
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchSearchParams> }) {
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q.trim().slice(0, 1000) : "";
  return <CampusSearch key={initialQuery} initialQuery={initialQuery} />;
}
