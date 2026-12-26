import type { Metadata } from "next";
import { BorrowHub } from "@/components/borrow-hub";

export const metadata: Metadata = { title: "定点借用 · 骑迹" };

export default function BorrowPage() {
  return <BorrowHub />;
}
