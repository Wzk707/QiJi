"use client";

import Link from "next/link";
import { useDemoRole } from "./demo-shell";

export function StatsAdminLink({ storageLabel }: { storageLabel: string }) {
  const role = useDemoRole();
  if (role !== "admin") return null;

  return (
    <Link href="/me" className="text-xs font-semibold text-blue-200 hover:text-white hover:underline">
      {storageLabel} · 进入管理台 ›
    </Link>
  );
}
