"use client";

import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { CAMPUS_MAP_CENTER, CAMPUS_OPERATIONAL_BOUNDS } from "@/lib/parking-zones";
import type { ParkingZoneStat } from "@/types/bike";

interface CampusParkingMapProps {
  zones: ParkingZoneStat[];
  onReportViolation: (zone: ParkingZoneStat) => void;
}

export function CampusParkingMap({ zones, onReportViolation }: CampusParkingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<LayerGroup | null>(null);
  const [selectedId, setSelectedId] = useState<string>(zones[0]?.id ?? "");
  const [locating, setLocating] = useState(false);
  const [locStatus, setLocStatus] = useState("");

  const selected = zones.find((z) => z.id === selectedId) ?? zones[0];

  useEffect(() => {
    let active = true;
    async function init() {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (!active || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: CAMPUS_MAP_CENTER,
        zoom: 16,
        minZoom: 14,
        maxZoom: 19,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(map);

      L.polygon(CAMPUS_OPERATIONAL_BOUNDS, {
        color: "#2563eb",
        weight: 2,
        dashArray: "6 6",
        fillColor: "#2563eb",
        fillOpacity: 0.05,
      }).addTo(map);

      markersRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    }
    void init();
    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function renderPins() {
      const group = markersRef.current;
      if (!group) return;
      const L = await import("leaflet");
      if (cancelled || !markersRef.current) return;
      group.clearLayers();

      for (const zone of zones) {
        const isSelected = zone.id === selected?.id;
        const alert = zone.pendingViolationsCount > 0 || zone.crowdLevel === "紧张";
        const bg = isSelected ? (alert ? "#d97706" : "#2563eb") : "#ffffff";
        const fg = isSelected ? "#ffffff" : (alert ? "#d97706" : "#2563eb");
        const border = alert ? "#d97706" : "#2563eb";
        const icon = L.divIcon({
          className: "qiji-p-marker",
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <div style="min-width:28px;height:28px;padding:0 6px;border-radius:8px;background:${bg};color:${fg};border:2px solid ${border};font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;gap:2px;box-shadow:0 3px 10px rgba(14,34,61,.22);white-space:nowrap;">
              P${zone.occupied > 0 ? `<span style="font-size:10px;opacity:.9;">${zone.occupied}</span>` : ""}
            </div>
            <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${border};margin-top:-1px;"></div>
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const marker = L.marker([zone.lat, zone.lng], { icon }).addTo(group);
        marker.on("click", () => {
          setSelectedId(zone.id);
          mapRef.current?.panTo([zone.lat, zone.lng], { animate: true });
        });
      }
    }
    void renderPins();
    return () => { cancelled = true; };
  }, [zones, selected?.id]);

  function handleLocate() {
    if (!navigator.geolocation) {
      setLocStatus("当前浏览器不支持定位。");
      return;
    }
    setLocating(true);
    setLocStatus("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        if (mapRef.current) {
          const L = await import("leaflet");
          mapRef.current.setView([latitude, longitude], 17, { animate: true });
          L.circleMarker([latitude, longitude], {
            radius: 7,
            color: "#ffffff",
            weight: 2,
            fillColor: "#10b981",
            fillOpacity: 1,
          }).addTo(mapRef.current).bindTooltip("我的位置", { direction: "top" });
          setLocStatus("已定位到当前位置。");
        }
      },
      () => {
        setLocating(false);
        setLocStatus("未能获取定位权限，已保持 PTU 紫霄校区中心视角。");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-campus-line bg-slate-100">
        <div
          ref={containerRef}
          className="h-[340px] w-full sm:h-[400px]"
          aria-label="PTU 紫霄校区自行车规范停放区交互地图"
        />
        <div className="pointer-events-none absolute top-3 left-1/2 z-[400] -translate-x-1/2 rounded-full border border-campus-line bg-white/95 px-3 py-1 text-xs font-semibold text-campus-ink shadow-sm whitespace-nowrap">
          PTU 规范停放区 · 点击 P 点查看真实记录
        </div>
        <button
          type="button"
          onClick={handleLocate}
          disabled={locating}
          className="absolute right-3 bottom-6 z-[400] inline-flex items-center gap-1.5 rounded-full border border-campus-line bg-white px-3 py-1.5 text-xs font-semibold text-campus-brand shadow-md hover:bg-campus-soft disabled:opacity-60"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
          {locating ? "定位中…" : "定位"}
        </button>
      </div>

      {locStatus && <p className="text-xs text-campus-muted" role="status">{locStatus}</p>}

      {selected && (
        <div className="campus-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-campus-brand">{selected.zone} · {selected.location}</span>
              {selected.pendingViolationsCount > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  待处理违停 {selected.pendingViolationsCount}
                </span>
              )}
            </div>
            <h3 className="text-sm font-bold text-campus-ink">{selected.name}</h3>
            <p className="text-xs text-campus-muted tabular-nums">
              登记常停 <strong className="text-campus-ink">{selected.registeredCount}</strong> ·
              可借黄车 <strong className="text-amber-700">{selected.availableSharedCount}</strong> ·
              待处理动态 <strong className="text-campus-ink">{selected.openReportsCount}</strong>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href={`/find?campusPlaceId=${encodeURIComponent(selected.campusPlaceId)}`}
              className="campus-button campus-button--secondary min-h-9 px-3 text-xs"
            >
              查看动态 ›
            </Link>
            <button
              type="button"
              className="campus-button min-h-9 px-3 text-xs"
              onClick={() => onReportViolation(selected)}
            >
              在此上报违停
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
