import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoShell } from "@/components/demo-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "智寻校园",
  description: "校园失物招领服务平台",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#F4F8FF" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><DemoShell>{children}</DemoShell></body>
    </html>
  );
}
