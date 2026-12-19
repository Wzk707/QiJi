"use client";

import Image from "next/image";
import { useState } from "react";
import { CAMPUS_LOCATIONS, CAMPUS_MAP_POINTS, campusPlace, type CampusLocation, type CampusPlaceId } from "@/types/api";

const maps = [
  { id: "central", label: "林庐 / 渭庄", src: "/maps/putian-central.jpg", width: 1440, height: 1132 },
  { id: "east", label: "东区", src: "/maps/putian-east.jpg", width: 1170, height: 1514 },
] as const;

interface CampusMapPickerProps {
  location: CampusLocation | "";
  placeId?: CampusPlaceId;
  onLocation: (location: CampusLocation | "", placeId?: CampusPlaceId) => void;
}

export function CampusMapPicker({ location, placeId, onLocation }: CampusMapPickerProps) {
  const [mapId, setMapId] = useState<(typeof maps)[number]["id"]>("central");
  const map = maps.find((entry) => entry.id === mapId) ?? maps[0];
  const points = CAMPUS_MAP_POINTS.filter((point) => point.map === map.id);
  const selected = campusPlace(placeId);

  function choose(id: string) {
    const point = campusPlace(id);
    if (!point) {
      onLocation(location);
      return;
    }
    setMapId(point.map);
    onLocation(point.location, point.id);
  }

  return (
    <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="publish-location-title">
      <h2 id="publish-location-title" className="text-xl font-semibold">物品地点</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="publish-place" className="text-sm font-semibold">地图地标（可选）</label>
          <select id="publish-place" name="campusPlaceId" className="campus-control w-full"
            value={placeId ?? ""} onChange={(event) => choose(event.target.value)}>
            <option value="">选择地标或手动填写</option>
            {maps.map((entry) => (
              <optgroup key={entry.id} label={entry.label}>
                {CAMPUS_MAP_POINTS.filter((point) => point.map === entry.id).map((point) => (
                  <option value={point.id} key={point.id}>{point.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="publish-location" className="text-sm font-semibold">地点类别</label>
          <select id="publish-location" name="location" required className="campus-control w-full"
            value={location} onChange={(event) => {
              const value = CAMPUS_LOCATIONS.find((candidate) => candidate === event.target.value) ?? "";
              onLocation(value, selected?.location === value ? selected.id : undefined);
            }}>
            <option value="" disabled>请选择地点类别</option>
            {CAMPUS_LOCATIONS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        具体位置（可选）
        <input name="locationDetail" maxLength={100} className="campus-control" placeholder="例如：一楼入口、靠窗座位旁" />
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="校园地图片区">
        {maps.map((entry) => (
          <button key={entry.id} type="button" aria-pressed={map.id === entry.id}
            className={`campus-button ${map.id === entry.id ? "" : "campus-button--secondary"}`}
            onClick={() => setMapId(entry.id)}>{entry.label}</button>
        ))}
      </div>
      <div key={map.id} className="max-h-[34rem] overflow-auto rounded-xl border border-campus-line bg-campus-bg" tabIndex={0}
        role="region" aria-label={`${map.label}地图，可滚动查看`}>
        <div className="relative min-w-[26rem]">
          <Image src={map.src} unoptimized width={map.width} height={map.height}
            alt={`莆田学院${map.label}地图`} className="block h-auto w-full" />
          {points.map((point, index) => (
            <button key={point.id} type="button" className="campus-map-pin"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              title={point.label} aria-label={`选择${point.label}`} aria-pressed={point.id === placeId}
              onClick={() => choose(point.id)}>{index + 1}</button>
          ))}
        </div>
      </div>
      <p role="status" className="text-sm text-campus-muted">
        {selected ? `已选地点：${selected.label}` : "点选地图上的编号，或从上方列表选择地标。"}
      </p>
    </section>
  );
}
