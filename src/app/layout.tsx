import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoShell } from "@/components/demo-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "智寻校园 · 莆田学院校园失物招领",
  description: "莆田学院 AI 跨模态校园失物招领服务平台，支持对话寻物、以图搜图与防冒领智能核验。",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><DemoShell>{children}</DemoShell></body>
    </html>
  );
}
