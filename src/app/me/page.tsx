import type { Metadata } from "next";
import { MyCampusPage } from "@/components/my-campus";

export const metadata: Metadata = {
  title: "我的 · 智寻校园",
};

export default function MePage() {
  return <MyCampusPage />;
}
