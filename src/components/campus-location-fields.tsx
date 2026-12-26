"use client";

import { useState } from "react";
import { useCampusZonePrompt } from "./use-campus-zone-prompt";
import { CAMPUS_ZONES, CAMPUS_PLACES, campusPlace, type CampusZone, type CampusLocation, type CampusPlaceId, type PostType } from "@/types/api";

type TimePreset = "now" | "earlier" | "yesterday";

function toLocalDateTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function presetDateTime(preset: TimePreset): string {
  const now = new Date();
  if (preset === "now") return toLocalDateTime(now);
  if (preset === "earlier") return toLocalDateTime(new Date(now.getTime() - 2 * 60 * 60 * 1000));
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
  placeId,
  locationDetail,
  onLocationDetail,
  onLocation,
}: CampusLocationFieldsProps) {
  const [zone, setZone] = useState<CampusZone | "">(campusPlace(placeId)?.zone ?? "");
  const { zoneRef, prompt, showPrompt, clearPrompt } = useCampusZonePrompt();
  const [occurredAt, setOccurredAt] = useState(() => initialOccurredAt || presetDateTime("now"));
  const [preset, setPreset] = useState<TimePreset | undefined>(initialOccurredAt ? undefined : "now");
  const [showCustomTime, setShowCustomTime] = useState(Boolean(initialOccurredAt));
  const isFound = type === "found";

  function choose(value: string) {
    const place = campusPlace(value);
    if (place) {
      onLocation(place.location, place.id);
      return;
    }
    onLocation("");
  }

  function applyPreset(next: TimePreset) {
    setPreset(next);
    setOccurredAt(presetDateTime(next));
    setShowCustomTime(false);
  }

  return (
    <section className="campus-panel min-w-0 space-y-3.5 p-4 sm:p-5" aria-labelledby="publish-location-title">
      <h2 id="publish-location-title" className="text-sm font-bold text-campus-ink">
        {isFound ? "发现停放地点与时间" : "报失地点与时间"}
      </h2>
      <div className="grid gap-1.5">
        <label htmlFor="publish-zone" className="text-xs font-semibold text-campus-muted">校区</label>
        <select ref={zoneRef} id="publish-zone" className={`campus-control w-full ${prompt ? "ring-2 ring-campus-brand ring-offset-2" : ""}`} required value={zone} onChange={event => {
          clearPrompt();
          const next = CAMPUS_ZONES.find(value => value === event.target.value) ?? "";
          setZone(next);
          onLocation("");
        }}>
          <option value="" disabled>选择校区</option>
          {CAMPUS_ZONES.map(value => <option key={value}>{value}</option>)}
        </select>
        <label htmlFor="publish-place" className="text-xs font-semibold text-campus-muted">
          {isFound ? "发现停放点" : "报失停放点"} <span className="text-red-700" aria-hidden="true">*</span>
        </label>
        {zone ? <select id="publish-place" name="place" className="campus-control w-full" required
          value={placeId ?? ""}
          onChange={(event) => choose(event.target.value)}>
          <option value="" disabled>选择该区楼栋或停放点</option>
          {CAMPUS_PLACES.filter(place => place.zone === zone).map(place => (
            <option value={place.id} key={place.id}>{place.name}</option>
          ))}
        </select> : (
          <button id="publish-place" type="button" onClick={showPrompt}
            className="campus-control flex w-full items-center justify-between text-left">
            选择该区楼栋或停放点
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
          </button>
        )}
        {prompt && <div className="role-toast" role="status">请先选择校区</div>}
      </div>
      <label className="grid gap-1.5 text-xs font-semibold text-campus-muted">
        具体停放位置（选填）
        <input name="locationDetail" maxLength={100} className="campus-control font-normal"
          value={locationDetail ?? ""}
          onChange={(event) => onLocationDetail?.(event.target.value)}
          placeholder={isFound ? "如：南侧车棚第二排靠柱子旁" : "如：食堂门口东侧车位"} />
      </label>
      <div className="grid gap-2">
        <span className="text-xs font-semibold text-campus-muted">{isFound ? "发现时间（选填）" : "报失时间（选填）"}</span>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="快捷时间选择">
          {([
            ["now", "刚刚"],
            ["earlier", "2 小时前"],
            ["yesterday", "昨天"],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className="clean-pill" aria-pressed={preset === key} onClick={() => applyPreset(key)}>
              {label}
            </button>
          ))}
          <button type="button" className="clean-pill" aria-pressed={showCustomTime} onClick={() => setShowCustomTime((open) => !open)}>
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
