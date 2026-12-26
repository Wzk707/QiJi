import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoShell } from "@/components/demo-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "骑迹 · AI 校园自行车管理平台",
  description: "PTU 校园自行车管理平台，支持文字/拍照跨模态寻车、小智持续留意、防冒领车核验与停放管理。",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><DemoShell>{children}</DemoShell></body>
    </html>
  );
}
