import { PublishedMatches } from "@/components/published-matches";
export const metadata = { title: "发布后匹配 · 智寻校园" };
export default async function Page({ params }: { params: Promise<{id:string}> }) {
  const {id} = await params;
  return <PublishedMatches key={id} id={id}/>;
}
