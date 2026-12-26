"use client";

import Link from "next/link";
import { useState } from "react";
import { CAMPUS_ZONES, type CampusZone } from "@/types/api";
import type { ZonePlaceStat } from "@/lib/campus-dashboard";

const zones = CAMPUS_ZONES.map(zone => ({ id: zone, short: zone }));

export function CampusZoneMap({
  places,
  totalItems,
  mappedPlaceItems,
}: {
  places: ZonePlaceStat[];
  totalItems: number;
  mappedPlaceItems: number;
  unmappedPlaceItems: number;
}) {
  const [zone, setZone] = useState<CampusZone>("中区");
  const [showEmpty, setShowEmpty] = useState(false);
  const current = places
    .filter((place) => place.zone === zone)
    .sort((a, b) => b.count - a.count);
  const activePlaces = current.filter((place) => place.count > 0);
  const visible = showEmpty || activePlaces.length === 0 ? current : activePlaces;
  const emptyCount = current.length - activePlaces.length;
  const max = Math.max(1, ...current.map((place) => place.count));
  const zoneTotal = (id: CampusZone) =>
    places.filter((place) => place.zone === id).reduce((sum, place) => sum + place.count, 0);

  return (
    <section className="campus-panel p-4 sm:p-5" aria-labelledby="zone-map-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="zone-map-heading" className="text-[15px] font-bold text-campus-ink">三区停放点分布</h2>
          <p className="mt-0.5 text-xs text-campus-muted">
            已标注停放点 {mappedPlaceItems} / {totalItems} 条
          </p>
        </div>
        <div className="zone-tabs" role="group" aria-label="切换校区">
          {zones.map((item) => (
            <button key={item.id} type="button" aria-pressed={zone === item.id} onClick={() => { setZone(item.id); setShowEmpty(false); }}>
              {item.short}
              <span className="ml-1.5 text-xs opacity-70">{zoneTotal(item.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((place) => {
          const heat = place.count === 0 ? "none" : place.count >= max * 0.7 ? "hot" : "warm";
          return (
            <li key={place.id}>
              <Link href={`/?campusPlaceId=${encodeURIComponent(place.id)}`} className="zone-card" data-heat={heat}>
                <span className="zone-card-label line-clamp-2">{place.label}</span>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <strong className="text-base font-bold text-campus-navy tabular-nums">
                    {place.count} <small className="text-xs font-medium text-campus-muted">条</small>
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
      {emptyCount > 0 && activePlaces.length > 0 && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            className="text-xs font-semibold text-campus-brand hover:underline"
            onClick={() => setShowEmpty((prev) => !prev)}
          >
            {showEmpty ? "收起暂无记录停放点" : `查看全部 ${current.length} 个停放点（含 ${emptyCount} 个暂无记录）`}
          </button>
        </div>
      )}
    </section>
  );
}
