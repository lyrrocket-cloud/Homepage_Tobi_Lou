'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TripGpsPoint, TripTrackData } from '@/lib/trip-gps';

export interface TripMapPoint extends TripGpsPoint {
  day: number;
}

const TILE_ATTRIBUTION = '© OpenStreetMap contributors';
const GOLD_BRIGHT = '#E8C87A';
const GOLD_DIM = '#B8944A';
const GOLD_STROKE_DIM = 'rgba(232,200,122,0.55)';
const GOLD_STROKE_ACTIVE = '#FFF3C4';

interface TripActivitiesMapProps {
  points: TripMapPoint[];
  track?: TripTrackData | null;
  activeDay: number;
  onSelectDay?: (day: number) => void;
  // 没有点位时用于定位的地图中心 [lat, lng]
  fallbackCenter?: [number, number];
  // 配置了徒步说明的 Day（1-based），用于给左上角文字预留取景空间
  hikingNoteDay?: number | null;
}

// GeoJSON（[lng, lat]）转 Leaflet 的 [lat, lng]，按 feature.properties.day 分组
function trackSegmentsByDay(track?: TripTrackData | null): Map<number, [number, number][][]> {
  const byDay = new Map<number, [number, number][][]>();
  if (!track) return byDay;
  for (const feature of track.features) {
    if (feature.geometry?.type !== 'LineString') continue;
    const day = Number(feature.properties?.day ?? 5);
    if (!Number.isFinite(day)) continue;
    const segment = feature.geometry.coordinates
      .map(([lng, lat]) => [lat, lng] as [number, number])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
    if (segment.length < 2) continue;
    const list = byDay.get(day) ?? [];
    list.push(segment);
    byDay.set(day, list);
  }
  return byDay;
}

// 本地优先、远端兜底：清单命中时直接取 /tiles，未命中或本地 404 时回落 OSM.de
class LocalFirstTileLayer extends L.TileLayer {
  private localTiles: Set<string>;

  constructor(localTiles: Set<string>, options?: L.TileLayerOptions) {
    super('', options);
    this.localTiles = localTiles;
  }

  protected createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    const key = `${coords.z}/${coords.x}/${coords.y}`;
    const sub = ['a', 'b', 'c'][Math.abs(coords.x + coords.y) % 3];
    const remoteUrl = `https://${sub}.tile.openstreetmap.de/${key}.png`;
    let fellBack = false;
    tile.onload = () => done(undefined, tile);
    tile.onerror = () => {
      if (!fellBack) {
        fellBack = true;
        tile.src = remoteUrl;
        return;
      }
      done(new Error(`tile ${key} failed`), tile);
    };
    tile.src = this.localTiles.has(key) ? `/tiles/${key}.png` : remoteUrl;
    return tile;
  }
}

function styleMarker(marker: L.CircleMarker, active: boolean) {
  marker.setStyle({
    radius: active ? 7 : 4,
    color: active ? GOLD_STROKE_ACTIVE : GOLD_STROKE_DIM,
    weight: active ? 1.5 : 0.8,
    fillColor: active ? GOLD_BRIGHT : GOLD_DIM,
    fillOpacity: active ? 1 : 0.45,
  });
  const el = marker.getElement();
  if (el) {
    el.classList.add('trip-marker-gold');
    el.classList.toggle('trip-marker-gold-active', active);
  }
  if (active) marker.bringToFront();
}

function boundsOfDay(points: Array<{ lat: number; lng: number }>) {
  const lats = points.map(p => p.lat);
  const lngs = points.map(p => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    bounds: L.latLngBounds([minLat, minLng], [maxLat, maxLng]),
    minLat,
    maxLat,
    minLng,
    maxLng,
  };
}

// 活动页背景地图：本地瓦片优先 + 远端兜底，低一级 zoom 占位，金色描点
export function TripActivitiesMap({
  points,
  track,
  activeDay,
  onSelectDay,
  fallbackCenter,
  hikingNoteDay,
}: TripActivitiesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ marker: L.CircleMarker; day: number }[]>([]);
  const trackLayersRef = useRef<L.Polyline[]>([]);
  const trackSegmentsByDayRef = useRef<Map<number, [number, number][][]>>(new Map());
  const refitRef = useRef<() => void>(() => {});
  const fitDayRef = useRef<(day: number, animate: boolean) => void>(() => {});
  const lastFitDayRef = useRef<number | null>(null);
  const fitTimerRef = useRef<number | null>(null);
  const activeDayRef = useRef(activeDay);
  const onSelectDayRef = useRef(onSelectDay);
  const hikingNoteDayRef = useRef(hikingNoteDay);
  const pointsRef = useRef(points);
  const fallbackCenterRef = useRef(fallbackCenter);
  const localTilesRef = useRef<Set<string>>(new Set());
  const prefetchedRef = useRef<Set<string>>(new Set());
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    activeDayRef.current = activeDay;
  }, [activeDay]);

  useEffect(() => {
    onSelectDayRef.current = onSelectDay;
  }, [onSelectDay]);

  useEffect(() => {
    hikingNoteDayRef.current = hikingNoteDay;
  }, [hikingNoteDay]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    trackSegmentsByDayRef.current = trackSegmentsByDay(track);
  }, [track]);

  // 初始化地图：先读本地瓦片清单；清单不可用时全部走远端
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let map: L.Map | null = null;
    let observer: ResizeObserver | null = null;
    let abort: AbortController | null = null;

    (async () => {
      const localTiles = new Set<string>();
      try {
        abort = new AbortController();
        const timer = window.setTimeout(() => abort?.abort(), 2500);
        const res = await fetch('/tiles/manifest.json', { cache: 'force-cache', signal: abort.signal });
        window.clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.tiles)) {
            for (const key of data.tiles) if (typeof key === 'string') localTiles.add(key);
          }
        }
      } catch {
        // 清单不可用时保持空集合：所有瓦片走远端
      }
      if (cancelled) return;
      localTilesRef.current = localTiles;

      map = L.map(el, {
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
      // 压暗层通过 tilePane 半透明叠加实现：底色 + 瓦片 55% 不透明度
      // 等价于在瓦片上覆盖 rgba(8,8,10,0.45)，且天然位于描点之下
      map.getContainer().style.background = '#08080a';

      // 初始直接落在当天第一个点附近，zoom 与按天取景的低倍一致，
      // 避免先请求未托管的 z13 边缘瓦片（会触发远端兜底）
      const initial = pointsRef.current.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      const first = initial.find(p => p.day === activeDayRef.current) ?? initial[0];
      if (first) map.setView([first.lat, first.lng], 12);
      else map.setView(fallbackCenterRef.current ?? [23.05, 115.5], 9);

      // 轨迹专用 pane：位于瓦片(200)/压暗层之上、描点 overlay(400) 之下
      const trackPane = map.createPane('tripTrackPane');
      trackPane.style.zIndex = '380';
      trackPane.style.pointerEvents = 'none';

      // 低一级 zoom 占位层：先显示粗瓦片，主层加载完成后覆盖
      const placeholder = new LocalFirstTileLayer(localTiles, {
        minZoom: 3,
        maxZoom: 19,
        maxNativeZoom: 12,
        detectRetina: false,
        updateWhenIdle: false,
        keepBuffer: 2,
        opacity: 1,
        zIndex: 0,
        className: 'trip-tile-placeholder',
      });
      placeholder.addTo(map);

      const main = new LocalFirstTileLayer(localTiles, {
        minZoom: 3,
        maxZoom: 19,
        detectRetina: false,
        updateWhenIdle: false,
        keepBuffer: 4,
        zIndex: 1,
      });
      main.addTo(map);

      // 浅色 OSM 瓦片做深色化处理，贴合站点深色风格
      const tilePane = map.getPane('tilePane');
      if (tilePane) {
        tilePane.style.filter = 'invert(1) grayscale(0.9) brightness(1.02) contrast(0.9)';
        // 半透明压暗：与底色 #08080a 混合 ≈ rgba(8,8,10,0.45) 的蒙层
        tilePane.style.opacity = '0.55';
      }

      observer = new ResizeObserver(() => {
        map?.invalidateSize();
        refitRef.current();
      });
      observer.observe(el);

      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      abort?.abort();
      observer?.disconnect();
      map?.remove();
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
        radius: 4,
        color: GOLD_STROKE_DIM,
        weight: 0.8,
        fillColor: GOLD_DIM,
        fillOpacity: 0.45,
        interactive: true,
        className: 'trip-marker-gold',
      });
      marker.on('click', () => onSelectDayRef.current?.(point.day));
      marker.addTo(map);
      styleMarker(marker, point.day === activeDayRef.current);
      return { marker, day: point.day };
    });

    // 按当前 Day 的点位重新取景；单点或极小范围用固定 zoom
    const fitDay = (day: number, animate: boolean) => {
      const dayPoints = valid.filter(p => p.day === day);
      if (!dayPoints.length) return;
      // 取景同时包住当天点位与当天轨迹
      const trackLines = trackSegmentsByDayRef.current.get(day) ?? [];
      const hasTrack = trackLines.length > 0;
      const fitPoints: Array<{ lat: number; lng: number }> = hasTrack
        ? [
            ...dayPoints,
            ...trackLines.flatMap(segment =>
              segment.map(([lat, lng]) => ({ lat, lng })),
            ),
          ]
        : dayPoints;
      const { minLat, maxLat, minLng, maxLng } = boundsOfDay(fitPoints);

      const size = map.getSize();
      const isCompact = size.x < 768;
      const padX = isCompact ? 24 : 64;
      // 配置了徒步说明的当天，左上角文字需要预留到文字底部以下；其他天不占这块
      const hasNote = hikingNoteDayRef.current === day;
      const topInset = hasNote ? (isCompact ? 212 : 214) : isCompact ? 96 : 72;
      // 底部留出标题与 Day 轮播的高度
      const rawBottom = Math.round(size.y * (isCompact ? 0.46 : 0.3));
      const bottomInset = Math.min(rawBottom, Math.max(40, size.y - topInset - 120));

      if (dayPoints.length === 1 || (maxLng - minLng < 0.002 && maxLat - minLat < 0.002)) {
        const center: [number, number] = [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
        if (animate) map.flyTo(center, 15, { duration: 1, easeLinearity: 0.25 });
        else map.setView(center, 15, { animate: false });
        return;
      }

      const bounds = L.latLngBounds([minLat, minLng], [maxLat, maxLng]);
      if (!animate) {
        map.fitBounds(bounds, {
          paddingTopLeft: [padX, topInset],
          paddingBottomRight: [padX, bottomInset],
          maxZoom: 15,
          animate: false,
        });
        return;
      }

      // 悬停切换与照片页背景换图一致：约 1s ease-out；只对最终悬停的 Day 取景
      const fitZoom = map.getBoundsZoom(bounds, false, L.point(padX * 2, topInset + bottomInset));
      const targetZoom = Math.min(15, Math.round(fitZoom * 4) / 4);
      const offsetY = (topInset - bottomInset) / 2;
      const centerPx = map.project(bounds.getCenter(), targetZoom).subtract([0, offsetY]);
      const center = map.unproject(centerPx, targetZoom);
      map.flyTo(center, targetZoom, { duration: 1, easeLinearity: 0.25 });
    };

    fitDayRef.current = fitDay;
    refitRef.current = () => fitDay(activeDayRef.current, false);
    fitDay(activeDayRef.current, false);
    lastFitDayRef.current = activeDayRef.current;
  }, [points, mapReady]);

  // 当天金色轨迹：按 properties.day 自动匹配；轨迹 pane 位于压暗层之上、点位之下
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const clearTrack = () => {
      trackLayersRef.current.forEach(layer => layer.remove());
      trackLayersRef.current = [];
    };

    clearTrack();
    const segments = trackSegmentsByDayRef.current.get(activeDay) ?? [];

    segments.forEach(segment => {
      const line = L.polyline(segment, {
        pane: 'tripTrackPane',
        color: '#E3C07E',
        weight: 3.5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
        className: 'trip-track-gold',
      });
      line.addTo(map);
      trackLayersRef.current.push(line);
    });

    return clearTrack;
  }, [activeDay, mapReady, track]);

  // Day 高亮联动 + 缩放到当天范围
  useEffect(() => {
    markersRef.current.forEach(({ marker, day }) => {
      styleMarker(marker, day === activeDay);
    });
    if (lastFitDayRef.current !== activeDay) {
      if (fitTimerRef.current) window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = window.setTimeout(() => {
        fitDayRef.current(activeDay, true);
        lastFitDayRef.current = activeDay;
        fitTimerRef.current = null;
      }, 100);
    }
    return () => {
      if (fitTimerRef.current) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    };
  }, [activeDay]);

  // 进入活动页/切换 Day 时，预取当天及相邻 Day 的本地瓦片（目标 zoom + 低一级占位）
  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current;
    if (!map) return;

    const valid = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const days = [...new Set(valid.map(p => p.day))].sort((a, b) => a - b);
    const idx = days.indexOf(activeDay);
    if (idx < 0) return;

    const prefetchDay = (day: number) => {
      const dayPoints = valid.filter(p => p.day === day);
      if (!dayPoints.length) return;
      const { bounds } = boundsOfDay(dayPoints);
      const size = map.getSize();
      const isCompact = size.x < 768;
      const padX = isCompact ? 24 : 64;
      const topInset = isCompact ? 96 : 72;
      const rawBottom = Math.round(size.y * (isCompact ? 0.46 : 0.3));
      const bottomInset = Math.min(rawBottom, Math.max(40, size.y - topInset - 120));
      const fitZoom = Math.max(
        3,
        Math.min(15, Math.floor(map.getBoundsZoom(bounds, false, L.point(padX * 2, topInset + bottomInset))))
      );
      const zooms = fitZoom > 8 ? [fitZoom, fitZoom - 1] : [fitZoom];
      const queue: string[] = [];
      for (const z of zooms) {
        const nw = map.project(bounds.getNorthWest(), z);
        const se = map.project(bounds.getSouthEast(), z);
        const x0 = Math.max(0, Math.floor(Math.min(nw.x, se.x) / 256) - 1);
        const x1 = Math.min(2 ** z - 1, Math.floor(Math.max(nw.x, se.x) / 256) + 1);
        const y0 = Math.max(0, Math.floor(Math.min(nw.y, se.y) / 256) - 1);
        const y1 = Math.min(2 ** z - 1, Math.floor(Math.max(nw.y, se.y) / 256) + 1);
        for (let x = x0; x <= x1; x++) {
          for (let y = y0; y <= y1; y++) queue.push(`${z}/${x}/${y}`);
        }
      }

      let cursor = 0;
      const run = () => {
        while (cursor < queue.length) {
          const key = queue[cursor++];
          if (!localTilesRef.current.has(key) || prefetchedRef.current.has(key)) continue;
          prefetchedRef.current.add(key);
          const img = new Image();
          img.decoding = 'async';
          img.onload = img.onerror = () => window.setTimeout(run, 0);
          img.src = `/tiles/${key}.png`;
          return;
        }
      };
      for (let w = 0; w < 4; w++) run();
    };

    const timers = [
      window.setTimeout(() => prefetchDay(activeDay), 0),
      idx + 1 < days.length ? window.setTimeout(() => prefetchDay(days[idx + 1]), 350) : 0,
      idx - 1 >= 0 ? window.setTimeout(() => prefetchDay(days[idx - 1]), 700) : 0,
    ];
    return () => timers.forEach(t => window.clearTimeout(t));
  }, [points, mapReady, activeDay]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0a0a0f]">
      <style>{`
        .trip-activities-map { pointer-events: none; }
        .trip-activities-map .leaflet-interactive { pointer-events: auto; cursor: pointer; }
        .trip-marker-gold { filter: drop-shadow(0 0 3px rgba(232,200,122,0.8)) drop-shadow(0 0 9px rgba(232,200,122,0.35)); }
        .trip-marker-gold-active { filter: drop-shadow(0 0 5px rgba(255,238,180,0.95)) drop-shadow(0 0 14px rgba(232,200,122,0.65)); }
        .trip-track-gold { filter: drop-shadow(0 0 3px rgba(232,200,122,0.65)) drop-shadow(0 0 9px rgba(232,200,122,0.3)); }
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
