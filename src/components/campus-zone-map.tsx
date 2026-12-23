"use client";

import Link from "next/link";
import { useState } from "react";
import type { ZonePlaceStat } from "@/lib/campus-dashboard";

const zones = [
  { id: "central" as const, short: "林庐 / 渭庄", extra: "（中区）" },
  { id: "east" as const, short: "东区校区", extra: "" },
];

export function CampusZoneMap({
  places,
  totalItems,
  mappedPlaceItems,
  unmappedPlaceItems,
}: {
  places: ZonePlaceStat[];
  totalItems: number;
  mappedPlaceItems: number;
  unmappedPlaceItems: number;
}) {
  const [zone, setZone] = useState<"central" | "east">("central");
  const current = places
    .filter((place) => place.zone === zone)
    .sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...current.map((place) => place.count));
  const zoneTotal = (id: "central" | "east") =>
    places.filter((place) => place.zone === id).reduce((sum, place) => sum + place.count, 0);

  return (
    <section className="campus-panel p-5 sm:p-7" aria-labelledby="zone-map-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="zone-map-heading" className="text-lg font-bold sm:text-xl">莆田学院双校区地标分布</h2>
          <p className="mt-0.5 text-xs text-campus-muted">
            统计口径：全站招领与寻物共 {totalItems} 条，其中 {mappedPlaceItems} 条已标注具体地标
            {unmappedPlaceItems > 0 ? `（另有 ${unmappedPlaceItems} 条仅标注大致区域）` : ""}
          </p>
        </div>
        <div className="zone-tabs" role="group" aria-label="切换校区">
          {zones.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={zone === item.id}
              onClick={() => setZone(item.id)}
            >
              {item.short}
              {item.extra && <span className="hidden sm:inline">{item.extra}</span>}
              <span className="ml-1.5 text-xs opacity-75">{zoneTotal(item.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="mt-3 text-xs text-campus-muted">
        提示：色块越深代表该地标记录越集中，点击任意地标卡片可直接前往广场查看该处物品。
      </p>

      <ul className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {current.map((place) => {
          const heat = place.count === 0 ? "none" : place.count >= max * 0.7 ? "hot" : "warm";
          return (
            <li key={place.id}>
              <Link
                href={`/?campusPlaceId=${encodeURIComponent(place.id)}`}
                className="zone-card"
                data-heat={heat}
              >
                <span className="zone-card-label">{place.label}</span>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <strong className="text-base font-extrabold tabular-nums">
                    {place.count} <small className="text-xs font-semibold">条</small>
                  </strong>
                  {place.openCount > 0 && (
                    <span className="text-[11px] font-semibold text-campus-brand">{place.openCount} 待处理</span>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
