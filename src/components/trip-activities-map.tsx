'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TripGpsPoint, TripTrackData } from '@/lib/trip-gps';

export interface TripMapPoint extends TripGpsPoint {
  day: number;
}

// 地图只需要坐标与所属 Day；活动集把多行程合并时用这些字段
export interface TripMapPointLike {
  lat: number;
  lng: number;
  day: number;
}

const TILE_ATTRIBUTION = '© OpenStreetMap contributors';
const GOLD_BRIGHT = '#E8C87A';
const GOLD_DIM = '#B8944A';
const GOLD_STROKE_DIM = 'rgba(232,200,122,0.55)';
const GOLD_STROKE_ACTIVE = '#FFF3C4';

interface TripActivitiesMapProps {
  points: TripMapPointLike[];
  track?: TripTrackData | null;
  activeDay: number;
  onSelectDay?: (day: number) => void;
  // 没有点位时用于定位的地图中心 [lat, lng]
  fallbackCenter?: [number, number];
  // 配置了徒步说明的 Day（1-based），用于给左上角文字预留取景空间
  hikingNoteDay?: number | null;
  // 外部计算的底部安全区（像素），覆盖内部比例计算
  bottomInset?: number | null;
  // 无显式底部安全区时按地图高度取的比例（浮层抽屉场景传入）
  bottomInsetRatio?: number | null;
  // 右侧浮层宽度（像素）：取景时为右侧面板预留空间，避免轨迹被面板压住
  rightInset?: number;
  // 外部计算的顶部安全区（像素）；嵌入面板时覆盖按标题/说明文字估算的默认值
  topInset?: number | null;
  // activeDay 未命中任何点位时（「全部」总览）按全部点位与轨迹取景
  fitAllWhenIdle?: boolean;
  // 非当前天的轨迹以暗金常显（活动集总览），当前天轨迹仍为亮金
  showAllTracks?: boolean;
  // 单条取景时四周额外留白（px）与最大缩放级别；不传则维持原有紧贴取景
  fitPadding?: number;
  maxFitZoom?: number;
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

// 本地优先、远端兜底：清单命中时按 WebP → PNG → OSM.de 顺序回退
// 清单未命中时直接走远端，不多发两次本地 404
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
    const hasLocal = this.localTiles.has(key);
    // 回退顺序：WebP（清单命中才尝试，省 404）→ PNG → 远端
    const candidates: string[] = hasLocal
      ? [`/tiles/${key}.webp`, `/tiles/${key}.png`, remoteUrl]
      : [remoteUrl];

    let phase = 0 as 0 | 1 | 2 | 3;
    let settled = false;
    const callDone = (err?: Error) => {
      if (settled) return;
      settled = true;
      done(err, tile);
    };

    tile.onload = () => callDone();
    tile.onerror = () => {
      phase++;
      if (phase >= candidates.length) {
        callDone(new Error(`tile ${key} failed after ${candidates.length} tries`));
        return;
      }
      // 已走到远端 → 不再换源
      tile.src = candidates[phase];
    };
    tile.src = candidates[0];
    return tile;
  }
}

function styleMarker(marker: L.CircleMarker, active: boolean) {
  const compact = typeof window !== 'undefined' && window.innerWidth < 768;
  marker.setStyle({
    radius: active ? (compact ? 6 : 7) : (compact ? 3.5 : 4),
    color: active ? GOLD_STROKE_ACTIVE : GOLD_STROKE_DIM,
    weight: active ? 1.5 : 0.8,
    fillColor: active ? GOLD_BRIGHT : GOLD_DIM,
    fillOpacity: active ? 1 : 0.45,
  });
  const el = marker.getElement();
  if (el) {
    el.classList.add('trip-marker-gold');
    el.classList.toggle('trip-marker-gold-active', active);
    el.classList.toggle('trip-marker-compact', compact);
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
  bottomInset,
  bottomInsetRatio,
  rightInset,
  topInset,
  fitAllWhenIdle,
  showAllTracks,
  fitPadding = 0,
  maxFitZoom = 15,
}: TripActivitiesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ marker: L.CircleMarker; day: number }[]>([]);
  const trackLayersRef = useRef<L.Polyline[]>([]);
  // 已执行过的轨迹淡入次数：首次进入立即显示，之后等飞行动画快结束时再淡入
  const trackFadeCountRef = useRef(0);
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
  const bottomInsetRef = useRef<number | null>(bottomInset ?? null);
  const bottomInsetRatioRef = useRef<number | null>(bottomInsetRatio ?? null);
  const rightInsetRef = useRef<number>(rightInset ?? 0);
  const topInsetRef = useRef<number | null>(topInset ?? null);
  // 单条活动取景：额外留白与最大缩放（活动集用它放大取景范围）
  const fitPaddingRef = useRef<number>(fitPadding ?? 0);
  const maxFitZoomRef = useRef<number>(maxFitZoom ?? 15);
  const fitAllRef = useRef(fitAllWhenIdle ?? false);
  const didFitRef = useRef(false);
  const isCompactRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    activeDayRef.current = activeDay;
  }, [activeDay]);

  useEffect(() => {
    onSelectDayRef.current = onSelectDay;
  }, [onSelectDay]);

  useEffect(() => {
    hikingNoteDayRef.current = hikingNoteDay;
    if (!mapReady) return;
    // 只有「同一天内说明变化」（桌面悬停预览）才需要单独补一次取景；
    // Day 切换由下面的取景 effect 统一驱动，避免这里用非动画取景把飞行动画打断。
    if (lastFitDayRef.current == null || lastFitDayRef.current !== activeDayRef.current) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    fitDayRef.current(activeDayRef.current, !reduced);
  }, [hikingNoteDay, mapReady]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    trackSegmentsByDayRef.current = trackSegmentsByDay(track);
  }, [track]);

  useEffect(() => {
    bottomInsetRef.current = bottomInset ?? null;
    // bottomInset 变化时重新取景
    if (mapReady) refitRef.current();
  }, [bottomInset, mapReady]);

  useEffect(() => {
    bottomInsetRatioRef.current = bottomInsetRatio ?? null;
    if (mapReady) refitRef.current();
  }, [bottomInsetRatio, mapReady]);

  useEffect(() => {
    rightInsetRef.current = rightInset ?? 0;
    if (mapReady) refitRef.current();
  }, [rightInset, mapReady]);

  useEffect(() => {
    topInsetRef.current = topInset ?? null;
    if (mapReady) refitRef.current();
  }, [topInset, mapReady]);

  useEffect(() => {
    fitAllRef.current = fitAllWhenIdle ?? false;
    if (mapReady) refitRef.current();
  }, [fitAllWhenIdle, mapReady]);

  useEffect(() => {
    fitPaddingRef.current = fitPadding;
    maxFitZoomRef.current = maxFitZoom;
    if (mapReady) refitRef.current();
  }, [fitPadding, maxFitZoom, mapReady]);

  // 初始化地图：先读本地瓦片清单；清单不可用时全部走远端
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let map: L.Map | null = null;
    let observer: ResizeObserver | null = null;
    let abort: AbortController | null = null;

    // 浅色 OSM 瓦片做深色化处理，贴合站点深色风格
    // 小屏提高不透明度到 0.75 + 微调亮度对比度，让地名可读；桌面保持 0.55
    let tilePane: HTMLElement | undefined = undefined;
    const applyTileStyle = () => {
      const compact = window.innerWidth < 768;
      isCompactRef.current = compact;
      if (!tilePane) return;
      if (compact) {
        tilePane.style.filter = 'invert(1) grayscale(0.85) brightness(1.08) contrast(0.95)';
        tilePane.style.opacity = '0.75';
      } else {
        tilePane.style.filter = 'invert(1) grayscale(0.9) brightness(1.02) contrast(0.9)';
        tilePane.style.opacity = '0.55';
      }
    };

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

      // 单层 LocalFirstTileLayer，避免 placeholder + main 双瓦片同 z/x/y 重复请求
      new LocalFirstTileLayer(localTiles, {
        minZoom: 3,
        maxZoom: 19,
        detectRetina: false,
        updateWhenIdle: true,
        keepBuffer: 4,
      }).addTo(map);

      tilePane = map.getPane('tilePane');
      applyTileStyle();

      observer = new ResizeObserver(() => {
        map?.invalidateSize();
        applyTileStyle();
        refitRef.current();
      });
      observer.observe(el);
      window.addEventListener('resize', applyTileStyle);

      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      abort?.abort();
      observer?.disconnect();
      window.removeEventListener('resize', applyTileStyle);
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

    // 把给定点位集合装进可视安全区；单点或极小范围用固定 zoom
    const fitTo = (
      day: number,
      fitPoints: Array<{ lat: number; lng: number }>,
      animate: boolean,
    ) => {
      if (!fitPoints.length) return;
      const { minLat, maxLat, minLng, maxLng } = boundsOfDay(fitPoints);

      const size = map.getSize();
      const isCompact = isCompactRef.current;
      const padX = (isCompact ? 24 : 64) + fitPaddingRef.current;
      const explicitTop = topInsetRef.current;
      // 配置了徒步说明的当天，左上角文字需要预留到文字底部以下；其他天不占这块
      const hasNote = explicitTop == null && hikingNoteDayRef.current === day;
      let topInset = explicitTop ?? (hasNote ? (isCompact ? 212 : 214) : isCompact ? 96 : 72);
      // 底部：外部计算的安全区优先，其次按外部比例（浮层抽屉），最后按内置比例 + 最小兜底
      let bottomInset = bottomInsetRef.current;
      if (bottomInset == null) {
        const ratio = bottomInsetRatioRef.current;
        const rawBottom = Math.round(
          size.y * (ratio != null ? ratio : isCompact ? 0.46 : 0.3),
        );
        bottomInset = Math.min(rawBottom, Math.max(40, size.y - topInset - 120));
      }

      // 手机端：按真实文字占位计算上下安全区，避免轨迹被徒步说明或标题块盖住。
      // 桌面端标题在左下 34% 栅格内、轨迹居中，保持原有取景不变。
      // 外部显式给了 topInset（嵌入式地图面板）时不再探测行程页的文字节点。
      if (explicitTop == null && isCompact && typeof document !== 'undefined') {
        if (hasNote) {
          const note = document.querySelector('[data-hiking-note-content]');
          if (note) {
            const rect = note.getBoundingClientRect();
            if (rect.height > 0) topInset = Math.max(topInset, Math.round(rect.bottom + 16));
          }
        }
        const title = document.querySelector('.trip-enter-title');
        if (title) {
          const textRects = [...title.querySelectorAll('h1, .truncate, button')]
            .map(el => el.getBoundingClientRect())
            .filter(r => r.width > 1 && r.height > 1);
          if (textRects.length) {
            const textTop = Math.min(...textRects.map(r => r.top));
            bottomInset = Math.max(bottomInset, Math.round(size.y - textTop + 16));
          }
        }
      }
      // 兜底：上下安全区之和不能吃掉整块地图
      topInset = Math.min(topInset, Math.max(0, size.y - 120));
      bottomInset = Math.min(bottomInset, Math.max(40, size.y - topInset - 120));

      if (fitPoints.length === 1 || (maxLng - minLng < 0.002 && maxLat - minLat < 0.002)) {
        const center: [number, number] = [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
        if (animate) map.flyTo(center, maxFitZoomRef.current, { duration: 0.8, easeLinearity: 0.25 });
        else map.setView(center, maxFitZoomRef.current, { animate: false });
        return;
      }

      const bounds = L.latLngBounds([minLat, minLng], [maxLat, maxLng]);
      const padRight = padX + rightInsetRef.current;
      if (!animate) {
        map.fitBounds(bounds, {
          paddingTopLeft: [padX, topInset],
          paddingBottomRight: [padRight, bottomInset],
          maxZoom: maxFitZoomRef.current,
          animate: false,
        });
        return;
      }

      // 悬停切换与照片页背景换图一致：约 1s ease-out；只对最终悬停的 Day 取景
      const fitZoom = map.getBoundsZoom(
        bounds,
        false,
        L.point(padX + padRight, topInset + bottomInset),
      );
      const targetZoom = Math.min(maxFitZoomRef.current, Math.round(fitZoom * 4) / 4);
      const offsetY = (topInset - bottomInset) / 2;
      // 右侧有浮层面板时把取景内容向左推，避免轨迹被面板压住
      const offsetX = (padX - padRight) / 2;
      const centerPx = map.project(bounds.getCenter(), targetZoom).subtract([offsetX, offsetY]);
      const center = map.unproject(centerPx, targetZoom);
      map.flyTo(center, targetZoom, { duration: 0.8, easeLinearity: 0.25 });
    };

    // 按 Day 取景；「全部」总览时退化为全部点位 + 全部轨迹
    const fitDay = (day: number, animate: boolean) => {
      const dayPoints = valid.filter(p => p.day === day);
      const trackLines = trackSegmentsByDayRef.current.get(day) ?? [];
      if (!dayPoints.length && !trackLines.length) {
        if (!fitAllRef.current) return;
        const all: Array<{ lat: number; lng: number }> = [...valid];
        for (const segments of trackSegmentsByDayRef.current.values()) {
          for (const segment of segments) {
            for (const [lat, lng] of segment) all.push({ lat, lng });
          }
        }
        fitTo(day, all, animate);
        return;
      }
      // 取景同时包住当天点位与当天轨迹
      const fitPoints: Array<{ lat: number; lng: number }> = trackLines.length
        ? [
            ...dayPoints,
            ...trackLines.flatMap(segment => segment.map(([lat, lng]) => ({ lat, lng }))),
          ]
        : dayPoints;
      fitTo(day, fitPoints, animate);
    };

    fitDayRef.current = fitDay;
    refitRef.current = () => fitDay(activeDayRef.current, false);
    // 首次挂载直接取景；轨迹后到（活动集懒加载）时用动画补一次，避免硬切
    const firstFit = !didFitRef.current;
    fitDay(activeDayRef.current, !firstFit);
    didFitRef.current = true;
    lastFitDayRef.current = activeDayRef.current;
  }, [points, mapReady, track]);

  // 当天金色轨迹：按 properties.day 自动匹配；轨迹 pane 位于压暗层之上、点位之下
  // 切换 Day 时旧轨迹淡出、新轨迹淡入，与地图 flyTo 配合
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const segments = trackSegmentsByDayRef.current.get(activeDay) ?? [];
    const layers: L.Polyline[] = segments.map(segment => {
      const line = L.polyline(segment, {
        pane: 'tripTrackPane',
        color: '#F2D492',
        weight: 4.5,
        opacity: 0,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
        className: 'trip-track-gold',
      });
      line.addTo(map);
      return line;
    });
    trackLayersRef.current = layers;

    // 淡入：Leaflet 在跨 zoom 级别的飞行动画中会整体缩放矢量层，
    // 此时轨迹坐标不可见，过早淡入会在动画尾声突然出现；等飞行接近结束再淡入。
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const firstFade = trackFadeCountRef.current === 0;
    trackFadeCountRef.current += 1;
    const delay = firstFade || reduced ? 0 : 950;
    const fadeInStart = performance.now() + delay;
    let rafIn = 0;
    const fadeIn = (now: number) => {
      if (now < fadeInStart) {
        rafIn = requestAnimationFrame(fadeIn);
        return;
      }
      const k = Math.min(1, (now - fadeInStart) / 420);
      const eased = 1 - Math.pow(1 - k, 3);
      layers.forEach(line => line.setStyle({ opacity: +(1 * eased).toFixed(3) }));
      if (k < 1) rafIn = requestAnimationFrame(fadeIn);
    };
    rafIn = requestAnimationFrame(fadeIn);

    return () => {
      cancelAnimationFrame(rafIn);
      // 旧轨迹不直接移除：320ms 淡出后再销毁，避免 Day 切换时轨迹硬切
      const batch = layers;
      if (!batch.length) return;
      const fadeOutStart = performance.now();
      const from = batch.map(line => Number(line.options.opacity ?? 0.95));
      const fadeOut = (now: number) => {
        const k = Math.min(1, (now - fadeOutStart) / 320);
        batch.forEach((line, i) => line.setStyle({ opacity: +(from[i] * (1 - k)).toFixed(3) }));
        if (k < 1) requestAnimationFrame(fadeOut);
        else batch.forEach(line => line.remove());
      };
      requestAnimationFrame(fadeOut);
      if (trackLayersRef.current === batch) trackLayersRef.current = [];
    };
  }, [activeDay, mapReady, track]);

  // 活动集总览：非当前天的轨迹常显为暗金，只随 track 变化重建，避免 Day 切换时整层闪烁
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !showAllTracks) return;

    let pane = map.getPane('tripTrackDimPane');
    if (!pane) {
      pane = map.createPane('tripTrackDimPane');
      pane.style.zIndex = '370';
      pane.style.pointerEvents = 'none';
    }

    const layers: L.Polyline[] = [];
    for (const segments of trackSegmentsByDayRef.current.values()) {
      for (const segment of segments) {
        // 底线：更宽、更低透明度，制造与点位同量级的发光感
        const glow = L.polyline(segment, {
          pane: 'tripTrackDimPane',
          color: '#E8C87A',
          weight: 10,
          opacity: 0.16,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
          className: 'trip-track-glow',
        });
        glow.addTo(map);
        layers.push(glow);

        const line = L.polyline(segment, {
          pane: 'tripTrackDimPane',
          color: '#DDBC72',
          weight: 3.5,
          opacity: 0.72,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
          className: 'trip-track-gold trip-track-gold-dim',
        });
        line.addTo(map);
        layers.push(line);
      }
    }

    return () => {
      layers.forEach(line => line.remove());
    };
  }, [track, mapReady, showAllTracks]);

  // Day 高亮联动 + 缩放到当天范围（手动触发，不自动取景）
  useEffect(() => {
    markersRef.current.forEach(({ marker, day }) => {
      styleMarker(marker, day === activeDay);
    });
    if (lastFitDayRef.current !== activeDay) {
      if (fitTimerRef.current) window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = window.setTimeout(() => {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        fitDayRef.current(activeDay, !reduced);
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

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0a0a0f]">
      <style>{`
        .trip-activities-map { pointer-events: none; }
        .trip-activities-map .leaflet-interactive { pointer-events: auto; cursor: pointer; }
        .trip-marker-gold { filter: drop-shadow(0 0 3px rgba(232,200,122,0.8)) drop-shadow(0 0 9px rgba(232,200,122,0.35)); }
        .trip-marker-gold-active { filter: drop-shadow(0 0 5px rgba(255,238,180,0.95)) drop-shadow(0 0 14px rgba(232,200,122,0.65)); }
        .trip-marker-gold.trip-marker-compact { filter: drop-shadow(0 0 2px rgba(232,200,122,0.5)) drop-shadow(0 0 5px rgba(232,200,122,0.25)); }
        .trip-marker-gold-active.trip-marker-compact { filter: drop-shadow(0 0 3px rgba(255,238,180,0.7)) drop-shadow(0 0 8px rgba(232,200,122,0.4)); }
        .trip-track-gold { filter: drop-shadow(0 0 4px rgba(255,238,180,0.85)) drop-shadow(0 0 12px rgba(232,200,122,0.6)); }
        .trip-track-gold-dim { filter: drop-shadow(0 0 3px rgba(232,200,122,0.55)) drop-shadow(0 0 9px rgba(232,200,122,0.28)); }
        .trip-track-glow { filter: drop-shadow(0 0 6px rgba(232,200,122,0.35)); }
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
