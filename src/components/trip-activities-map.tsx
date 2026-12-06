'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TripGpsPoint } from '@/lib/trip-gps';

export interface TripMapPoint extends TripGpsPoint {
  day: number;
}

const DAY_COLORS = ['#CEA472', '#E3C08D', '#A9BFAE', '#8FA8C4', '#C7A6B8'];

// 真实栅格瓦片：tile.openstreetmap.de 为 WGS84 / Web Mercator，本机与 NAS 实测可直连；
// 主域 tile.openstreetmap.org 与 carto/stadia 均不可用（carto 现要求 API key）。
const TILE_URL = 'https://{s}.tile.openstreetmap.de/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '© OpenStreetMap contributors';

interface TripActivitiesMapProps {
  points: TripMapPoint[];
  activeDay: number;
  onSelectDay?: (day: number) => void;
}

function styleMarker(marker: L.CircleMarker, day: number, active: boolean) {
  const color = DAY_COLORS[(day - 1) % DAY_COLORS.length];
  marker.setStyle({
    radius: active ? 6 : 3,
    color: active ? '#ffffff' : color,
    weight: active ? 1.2 : 0,
    fillColor: color,
    fillOpacity: active ? 1 : 0.38,
  });
  if (active) marker.bringToFront();
}

// 活动页背景地图：Leaflet 本地打包 + OSM 真实瓦片 + 按 Day 描点
export function TripActivitiesMap({ points, activeDay, onSelectDay }: TripActivitiesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ marker: L.CircleMarker; day: number }[]>([]);
  const refitRef = useRef<() => void>(() => {});
  const fitDayRef = useRef<(day: number, animate: boolean) => void>(() => {});
  const lastFitDayRef = useRef<number | null>(null);
  const activeDayRef = useRef(activeDay);
  const onSelectDayRef = useRef(onSelectDay);

  useEffect(() => {
    activeDayRef.current = activeDay;
  }, [activeDay]);

  useEffect(() => {
    onSelectDayRef.current = onSelectDay;
  }, [onSelectDay]);

  // 初始化地图：地图只作背景，禁用所有手势，避免挡住标题/轮播
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    });
    mapRef.current = map;
    map.getContainer().style.background = '#141416';
    // 默认落在潮汕—香港区域，GPS 点位就绪后会按范围重新取景
    map.setView([23.05, 115.5], 7);

    L.tileLayer(TILE_URL, {
      subdomains: ['a', 'b', 'c'],
      minZoom: 3,
      maxZoom: 19,
      detectRetina: false,
      updateWhenIdle: false,
      keepBuffer: 4,
    }).addTo(map);

    // 浅色 OSM 瓦片做深色化处理，贴合站点深色风格
    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter =
        'invert(1) grayscale(0.9) brightness(1.02) contrast(0.9)';
    }

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      refitRef.current();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
  }, []);

  // 重建点位并取景
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current = [];

    const valid = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (!valid.length) return;

    markersRef.current = valid.map(point => {
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: 3,
        color: DAY_COLORS[(point.day - 1) % DAY_COLORS.length],
        weight: 0,
        fillColor: DAY_COLORS[(point.day - 1) % DAY_COLORS.length],
        fillOpacity: 0.38,
        interactive: true,
      });
      styleMarker(marker, point.day, point.day === activeDayRef.current);
      marker.on('click', () => onSelectDayRef.current?.(point.day));
      marker.addTo(map);
      return { marker, day: point.day };
    });

    // 按当前 Day 的点位重新取景；单点或极小范围用固定 zoom
    const fitDay = (day: number, animate: boolean) => {
      const dayPoints = valid.filter(p => p.day === day);
      if (!dayPoints.length) return;
      const lats = dayPoints.map(p => p.lat);
      const lngs = dayPoints.map(p => p.lng);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);

      const size = map.getSize();
      const isCompact = size.x < 768;
      const padX = isCompact ? 24 : 64;
      const topInset = isCompact ? 96 : 72;
      // 底部留出标题与 Day 轮播的高度
      const rawBottom = Math.round(size.y * (isCompact ? 0.46 : 0.3));
      const bottomInset = Math.min(rawBottom, Math.max(40, size.y - topInset - 120));

      if (dayPoints.length === 1 || (maxLng - minLng < 0.002 && maxLat - minLat < 0.002)) {
        map.setView([(minLat + maxLat) / 2, (minLng + maxLng) / 2], 15, { animate });
        return;
      }
      map.fitBounds(L.latLngBounds([minLat, minLng], [maxLat, maxLng]), {
        paddingTopLeft: [padX, topInset],
        paddingBottomRight: [padX, bottomInset],
        maxZoom: 15,
        animate,
      });
    };

    fitDayRef.current = fitDay;
    refitRef.current = () => fitDay(activeDayRef.current, false);
    fitDay(activeDayRef.current, false);
    lastFitDayRef.current = activeDayRef.current;
  }, [points]);

  // Day 高亮联动 + 缩放到当天范围
  useEffect(() => {
    markersRef.current.forEach(({ marker, day }) => {
      styleMarker(marker, day, day === activeDay);
    });
    if (lastFitDayRef.current !== activeDay) {
      fitDayRef.current(activeDay, true);
      lastFitDayRef.current = activeDay;
    }
  }, [activeDay]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0a0a0f]">
      <style>{`
        .trip-activities-map { pointer-events: none; }
        .trip-activities-map .leaflet-interactive { pointer-events: auto; cursor: pointer; }
      `}</style>
      <div ref={containerRef} className="trip-activities-map absolute inset-0 z-0" style={{ isolation: 'isolate' }} />

      {/* 极简版权署名（OSM 要求）；Day 切换由底部轮播完成 */}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="pointer-events-auto absolute bottom-1 right-3 z-20 text-[9px] text-white/30 transition-colors hover:text-white/60 md:bottom-1.5 md:right-6"
      >
        {TILE_ATTRIBUTION}
      </a>
    </div>
  );
}
