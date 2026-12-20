"use client";

import { useState } from "react";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES, campusPlace, type CampusLocation, type CampusPlaceId } from "@/types/api";

const zones = [
  { id: "central", label: "林庐 / 渭庄" },
  { id: "east", label: "东区" },
] as const;

type TimePreset = "now" | "earlier" | "yesterday";

function toLocalDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function presetDateTime(preset: TimePreset): string {
  const now = new Date();
  if (preset === "now") return toLocalDateTime(now);
  if (preset === "earlier") {
    const earlier = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    return toLocalDateTime(earlier);
  }
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return toLocalDateTime(yesterday);
}

interface CampusLocationFieldsProps {
  location: CampusLocation | "";
  placeId?: CampusPlaceId;
  onLocation: (location: CampusLocation | "", placeId?: CampusPlaceId) => void;
}

export function CampusLocationFields({ location, placeId, onLocation }: CampusLocationFieldsProps) {
  const [occurredAt, setOccurredAt] = useState("");
  const [preset, setPreset] = useState<TimePreset>();

  function choose(value: string) {
    const place = campusPlace(value);
    if (place) {
      onLocation(place.location, place.id);
      return;
    }
    onLocation(CAMPUS_LOCATIONS.find((category) => value === `category:${category}`) ?? "");
  }

  function applyPreset(next: TimePreset) {
    setPreset(next);
    setOccurredAt(presetDateTime(next));
  }

  return (
    <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="publish-location-title">
      <h2 id="publish-location-title" className="text-xl font-semibold">地点和时间</h2>
      <div className="grid gap-1.5">
        <label htmlFor="publish-place" className="text-sm font-semibold">遗失或拾到地点</label>
        <select id="publish-place" name="place" className="campus-control w-full" required
          value={placeId ?? (location ? `category:${location}` : "")}
          onChange={(event) => choose(event.target.value)}>
          <option value="" disabled>选择地标或大致地点</option>
          {zones.map((zone) => (
            <optgroup key={zone.id} label={zone.label}>
              {CAMPUS_PLACES.filter((place) => place.zone === zone.id).map((place) => (
                <option value={place.id} key={place.id}>{place.label}</option>
              ))}
            </optgroup>
          ))}
          <optgroup label="只知道大致地点">
            {CAMPUS_LOCATIONS.map((category) => (
              <option key={category} value={`category:${category}`}>{category}</option>
            ))}
          </optgroup>
        </select>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        具体位置
        <input name="locationDetail" maxLength={100} className="campus-control" placeholder="例如：图书馆二楼自习区" />
      </label>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="publish-occurred-at" className="text-sm font-semibold">遗失或拾到时间</label>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="快捷时间选择">
            {([
              ["now", "刚刚"],
              ["earlier", "2 小时前"],
              ["yesterday", "昨天"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="landmark-chip !min-h-7 !px-2.5 !py-0.5 !text-xs"
                aria-pressed={preset === key}
                onClick={() => applyPreset(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <input
          id="publish-occurred-at"
          className="campus-control w-full"
          type="datetime-local"
          name="occurredAt"
          value={occurredAt}
          onChange={(event) => {
            setOccurredAt(event.target.value);
            setPreset(undefined);
          }}
        />
      </div>
    </section>
  );
}
