"use client";

import Link from "next/link";
import { useDemoRole } from "./demo-shell";

export function StatsAdminLink() {
  const role = useDemoRole();
  if (role !== "admin") return null;

  return (
    <Link href="/me" className="text-xs font-semibold text-blue-200 hover:text-white hover:underline">
      进入管理台 ›
    </Link>
  );
}
