import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { isDemoModeEnabled } from "@/app/api/_session";
import { DemoShell } from "@/components/demo-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "骑迹 · 校园自行车管理平台",
  description: "PTU 校园自行车管理平台，覆盖车辆登记、扫码挪车、违停与僵尸车治理及校园找车。",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#17161e" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><DemoShell demoMode={isDemoModeEnabled()}>{children}</DemoShell></body>
    </html>
  );
}
