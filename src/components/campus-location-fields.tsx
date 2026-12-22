"use client";

import { useState } from "react";
import { CAMPUS_LOCATIONS, CAMPUS_PLACES, campusPlace, type CampusLocation, type CampusPlaceId, type PostType } from "@/types/api";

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
    return toLocalDateTime(new Date(now.getTime() - 2 * 60 * 60 * 1000));
  }
  return toLocalDateTime(new Date(now.getTime() - 24 * 60 * 60 * 1000));
}

interface CampusLocationFieldsProps {
  type?: PostType;
  initialOccurredAt?: string;
  location: CampusLocation | "";
  placeId?: CampusPlaceId;
  locationDetail?: string;
  onLocationDetail?: (value: string) => void;
  onLocation: (location: CampusLocation | "", placeId?: CampusPlaceId) => void;
}

export function CampusLocationFields({
  type = "lost",
  initialOccurredAt = "",
  location,
  placeId,
  locationDetail,
  onLocationDetail,
  onLocation,
}: CampusLocationFieldsProps) {
  const [occurredAt, setOccurredAt] = useState(initialOccurredAt);
  const [preset, setPreset] = useState<TimePreset>();
  const [showCustomTime, setShowCustomTime] = useState(Boolean(initialOccurredAt));
  const isFound = type === "found";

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
    setShowCustomTime(false);
  }

  return (
    <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-5" aria-labelledby="publish-location-title">
      <h2 id="publish-location-title" className="text-base font-bold text-campus-ink">
        2. {isFound ? "拾到地点与时间" : "遗失地点与时间"}
      </h2>
      <div className="grid gap-1.5">
        <label htmlFor="publish-place" className="text-xs font-semibold text-campus-ink">
          {isFound ? "拾到地点" : "遗失地点"} <span className="text-red-700" aria-hidden="true">*</span>
        </label>
        <select id="publish-place" name="place" className="campus-control w-full" required
          value={placeId ?? (location ? `category:${location}` : "")}
          onChange={(event) => choose(event.target.value)}>
          <option value="" disabled>选择地标或大致区域</option>
          {zones.map((zone) => (
            <optgroup key={zone.id} label={zone.label}>
              {CAMPUS_PLACES.filter((place) => place.zone === zone.id).map((place) => (
                <option value={place.id} key={place.id}>{place.label}</option>
              ))}
            </optgroup>
          ))}
          <optgroup label="只知道大致区域">
            {CAMPUS_LOCATIONS.map((category) => (
              <option key={category} value={`category:${category}`}>{category}</option>
            ))}
          </optgroup>
        </select>
      </div>
      <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
        具体位置（选填）
        <input name="locationDetail" maxLength={100} className="campus-control font-normal"
          value={locationDetail ?? ""}
          onChange={(event) => onLocationDetail?.(event.target.value)}
          placeholder={isFound ? "如：二楼靠窗第三张桌" : "如：二楼靠窗自习区"} />
      </label>
      <div className="grid gap-2">
        <span className="text-xs font-semibold text-campus-muted">{isFound ? "拾到时间（选填）" : "遗失时间（选填）"}</span>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="快捷时间选择">
          {([
            ["now", "刚刚"],
            ["earlier", "2 小时前"],
            ["yesterday", "昨天"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="clean-pill"
              aria-pressed={preset === key}
              onClick={() => applyPreset(key)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="clean-pill"
            aria-pressed={showCustomTime}
            onClick={() => setShowCustomTime((open) => !open)}
          >
            自选时间
          </button>
        </div>
        <input
          id="publish-occurred-at"
          aria-label="自定义发生时间"
          className={showCustomTime ? "campus-control w-full" : "sr-only"}
          tabIndex={showCustomTime ? 0 : -1}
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
