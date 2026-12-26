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

// Standard WGS-84 -> GCJ-02 offset transform for AMap accuracy in mainland China.
function wgs84ToGcj02(lat: number, lng: number): [number, number] {
  const pi = Math.PI;
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const x = lng - 105.0;
  const y = lat - 35.0;
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  dLat += ((20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0) / 3.0;
  dLat += ((20.0 * Math.sin(y * pi) + 40.0 * Math.sin((y / 3.0) * pi)) * 2.0) / 3.0;
  dLat += ((160.0 * Math.sin((y / 12.0) * pi) + 320 * Math.sin((y * pi) / 30.0)) * 2.0) / 3.0;

  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  dLng += ((20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0) / 3.0;
  dLng += ((20.0 * Math.sin(x * pi) + 40.0 * Math.sin((x / 3.0) * pi)) * 2.0) / 3.0;
  dLng += ((150.0 * Math.sin((x / 12.0) * pi) + 300.0 * Math.sin((x / 30.0) * pi)) * 2.0) / 3.0;

  const radLat = (lat / 180.0) * pi;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * pi);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * pi);
  return [lng + dLng, lat + dLat]; // [lng, lat] for AMap
}

interface AMapMarkerInstance {
  on: (event: string, cb: () => void) => void;
  setMap: (map: unknown) => void;
}
interface AMapInstance {
  setCenter: (pos: [number, number]) => void;
  setZoomAndCenter: (zoom: number, pos: [number, number]) => void;
  add: (overlay: unknown) => void;
  remove: (overlays: unknown[]) => void;
  destroy: () => void;
}
interface AMapNamespace {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => AMapInstance;
  Polygon: new (opts: Record<string, unknown>) => unknown;
  Marker: new (opts: Record<string, unknown>) => AMapMarkerInstance;
  CircleMarker: new (opts: Record<string, unknown>) => unknown;
  Pixel: new (x: number, y: number) => unknown;
}

declare global {
  interface Window {
    _AMapSecurityConfig?: { serviceHost: string };
    AMap?: AMapNamespace;
  }
}

function pinHtml(zone: ParkingZoneStat, isSelected: boolean): string {
  const alert = zone.pendingViolationsCount > 0 || zone.crowdLevel === "紧张";
  const bg = isSelected ? (alert ? "#d97706" : "#2563eb") : "#ffffff";
  const fg = isSelected ? "#ffffff" : (alert ? "#d97706" : "#2563eb");
  const border = alert ? "#d97706" : "#2563eb";
  return `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;">
    <div style="min-width:28px;height:28px;padding:0 6px;border-radius:8px;background:${bg};color:${fg};border:2px solid ${border};font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;gap:2px;box-shadow:0 3px 10px rgba(14,34,61,.22);white-space:nowrap;">
      P${zone.occupied > 0 ? `<span style="font-size:10px;opacity:.9;">${zone.occupied}</span>` : ""}
    </div>
    <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${border};margin-top:-1px;"></div>
  </div>`;
}

function loadAmapScript(key: string): Promise<AMapNamespace> {
  if (window.AMap) return Promise.resolve(window.AMap);
  return new Promise((resolve, reject) => {
    // Route AMap security verification strictly through our own server proxy (never expose AMAP_SECURITY_CODE).
    window._AMapSecurityConfig = {
      serviceHost: `${window.location.origin}/_AMapService`,
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-qiji-amap="1"]');
    if (existing) {
      existing.addEventListener("load", () => (window.AMap ? resolve(window.AMap) : reject(new Error("AMap missing"))));
      existing.addEventListener("error", () => reject(new Error("AMap script error")));
      return;
    }
    const script = document.createElement("script");
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    script.async = true;
    script.dataset.qijiAmap = "1";
    script.onload = () => (window.AMap ? resolve(window.AMap) : reject(new Error("AMap init failed")));
    script.onerror = () => reject(new Error("AMap script load failed"));
    document.head.appendChild(script);
  });
}

export function CampusParkingMap({ zones, onReportViolation }: CampusParkingMapProps) {
  const amapKey = process.env.NEXT_PUBLIC_AMAP_KEY?.trim() ?? "";
  const containerRef = useRef<HTMLDivElement>(null);
  const amapRef = useRef<AMapInstance | null>(null);
  const amapMarkersRef = useRef<AMapMarkerInstance[]>([]);
  const leafletMapRef = useRef<LeafletMap | null>(null);
  const leafletLayerRef = useRef<LayerGroup | null>(null);
  const [engine, setEngine] = useState<"amap" | "osm">(amapKey ? "amap" : "osm");
  const [selectedId, setSelectedId] = useState<string>(zones[0]?.id ?? "");
  const [locating, setLocating] = useState(false);
  const [locStatus, setLocStatus] = useState("");

  const selected = zones.find((z) => z.id === selectedId) ?? zones[0];

  // Initialize AMap (when NEXT_PUBLIC_AMAP_KEY is configured) or fallback to Leaflet + OSM.
  useEffect(() => {
    let active = true;
    async function init() {
      if (!containerRef.current) return;

      if (amapKey) {
        try {
          const AMap = await loadAmapScript(amapKey);
          if (!active || !containerRef.current) return;
          const center = wgs84ToGcj02(CAMPUS_MAP_CENTER[0], CAMPUS_MAP_CENTER[1]);
          const map = new AMap.Map(containerRef.current, {
            center,
            zoom: 16,
            zooms: [14, 19],
            viewMode: "2D",
            mapStyle: "amap://styles/whitesmoke",
          });
          const polygonPath = CAMPUS_OPERATIONAL_BOUNDS.map(([lat, lng]) => wgs84ToGcj02(lat, lng));
          map.add(
            new AMap.Polygon({
              path: polygonPath,
              strokeColor: "#2563eb",
              strokeWeight: 2,
              strokeStyle: "dashed",
              fillColor: "#2563eb",
              fillOpacity: 0.05,
            }),
          );
          amapRef.current = map;
          setEngine("amap");
          return;
        } catch {
          if (!active) return;
          setEngine("osm");
        }
      }

      // Fallback: OpenStreetMap via Leaflet
      if (!containerRef.current || leafletMapRef.current) return;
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

      leafletLayerRef.current = L.layerGroup().addTo(map);
      leafletMapRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    }

    void init();
    return () => {
      active = false;
      if (amapRef.current) {
        amapRef.current.destroy();
        amapRef.current = null;
        amapMarkersRef.current = [];
      }
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        leafletLayerRef.current = null;
      }
    };
  }, [amapKey]);

  // Render parking pins on active map engine
  useEffect(() => {
    let cancelled = false;
    async function renderPins() {
      if (engine === "amap" && amapRef.current && window.AMap) {
        const AMap = window.AMap;
        if (amapMarkersRef.current.length) {
          amapRef.current.remove(amapMarkersRef.current);
          amapMarkersRef.current = [];
        }
        const nextMarkers: AMapMarkerInstance[] = [];
        for (const zone of zones) {
          const isSelected = zone.id === selected?.id;
          const pos = wgs84ToGcj02(zone.lat, zone.lng);
          const marker = new AMap.Marker({
            position: pos,
            content: pinHtml(zone, isSelected),
            offset: new AMap.Pixel(0, 0),
          });
          marker.on("click", () => {
            setSelectedId(zone.id);
            amapRef.current?.setCenter(pos);
          });
          amapRef.current.add(marker);
          nextMarkers.push(marker);
        }
        amapMarkersRef.current = nextMarkers;
        return;
      }

      const group = leafletLayerRef.current;
      if (!group) return;
      const L = await import("leaflet");
      if (cancelled || !leafletLayerRef.current) return;
      group.clearLayers();

      for (const zone of zones) {
        const isSelected = zone.id === selected?.id;
        const icon = L.divIcon({
          className: "qiji-p-marker",
          html: pinHtml(zone, isSelected),
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const marker = L.marker([zone.lat, zone.lng], { icon }).addTo(group);
        marker.on("click", () => {
          setSelectedId(zone.id);
          leafletMapRef.current?.panTo([zone.lat, zone.lng], { animate: true });
        });
      }
    }
    void renderPins();
    return () => { cancelled = true; };
  }, [zones, selected?.id, engine]);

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
        if (engine === "amap" && amapRef.current && window.AMap) {
          const gcj = wgs84ToGcj02(latitude, longitude);
          amapRef.current.setZoomAndCenter(17, gcj);
          amapRef.current.add(
            new window.AMap.CircleMarker({
              center: gcj,
              radius: 7,
              strokeColor: "#ffffff",
              strokeWeight: 2,
              fillColor: "#10b981",
              fillOpacity: 1,
            }),
          );
          setLocStatus("已定位到当前位置。");
          return;
        }
        if (leafletMapRef.current) {
          const L = await import("leaflet");
          leafletMapRef.current.setView([latitude, longitude], 17, { animate: true });
          L.circleMarker([latitude, longitude], {
            radius: 7,
            color: "#ffffff",
            weight: 2,
            fillColor: "#10b981",
            fillOpacity: 1,
          }).addTo(leafletMapRef.current).bindTooltip("我的位置", { direction: "top" });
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
