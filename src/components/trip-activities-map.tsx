'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TripGpsPoint, TripTrackData } from '@/lib/trip-gps';
import { TILES_MANIFEST_URL } from '@/lib/tiles-manifest';

export interface TripMapPoint extends TripGpsPoint {
  day: number;
}

// 地图只需要坐标与所属 Day；活动集把多行程合并时用这些字段
export interface TripMapPointLike {
  lat: number;
  lng: number;
  day: number;
  // 关联照片 key：选中活动时用它收窄高亮与取景范围
  photo?: string;
}

// 打卡点位（行程设置里的 checkins）：坐标来自关联照片的 GPS，day 为该照片所在天。
// 与照片散点分开维护：始终描点，但取景只纳入所属 Day 的点位，
// 避免其他天的打卡点把当天的轨迹取景拉飞
export interface TripMapPoi {
  key: string;
  lat: number;
  lng: number;
  day: number;
}

const TILE_ATTRIBUTION = '© OpenStreetMap contributors';
const TILE_ATTRIBUTION_LOCAL = '© OpenStreetMap contributors · 本地离线瓦片';
const LOCAL_TILE_ROOT = '/tiles';
// 远端瓦片兜底：默认关闭。生产环境不请求任何第三方瓦片服务，
// 仅在需要核对本地覆盖情况时用 NEXT_PUBLIC_TILE_REMOTE_FALLBACK=1 打开。
const REMOTE_TILE_FALLBACK = process.env.NEXT_PUBLIC_TILE_REMOTE_FALLBACK === '1';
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
  // 左上角是否有活动条目区（运动/打卡），用于给那块文字预留取景空间
  noteArea?: boolean;
  // 外部计算的底部安全区（像素），覆盖内部比例计算
  bottomInset?: number | null;
  // 无显式底部安全区时按地图高度取的比例（浮层抽屉场景传入）
  bottomInsetRatio?: number | null;
  // 右侧浮层宽度（像素）：取景时为右侧面板预留空间，避免轨迹被面板压住
  rightInset?: number;
  // 外部计算的顶部安全区（像素）；嵌入面板时覆盖按标题/说明文字估算的默认值
  topInset?: number | null;
  // 移动端可视带裁剪（像素）：顶部导航下方到卡片条上沿之外的区域不绘制地图。
  // Leaflet 容器仍是整屏尺寸（取景的像素空间与视口一致），只做视觉裁剪
  clipTop?: number | null;
  clipBottom?: number | null;
  // activeDay 未命中任何点位时（「全部」总览）按全部点位与轨迹取景
  fitAllWhenIdle?: boolean;
  // 非当前天的轨迹以暗金常显（活动集总览），当前天轨迹仍为亮金
  showAllTracks?: boolean;
  // 单条取景时四周额外留白（px）与最大缩放级别；不传则维持原有紧贴取景
  fitPadding?: number;
  maxFitZoom?: number;
  // 只有一个点的取景单独封顶（不传则与 maxFitZoom 一致）
  singlePointMaxZoom?: number | null;
  // 选中活动（运动条目）时只高亮它自己关联的照片点位，不传则按 Day 高亮
  activePhotos?: string[] | null;
  // 打卡点位：始终描点（金色，与照片散点同一套样式），取景只纳入当前 Day 的点位
  pois?: TripMapPoi[];
  // 选中的打卡点位 key：地图飞到该点并高亮
  activePoiKey?: string | null;
  // 点击打卡点位（与列表联动）
  onSelectPoi?: (key: string) => void;
  // 手机 / 平板（< lg）是否用更亮的瓦片滤镜：活动页的小地图（38svh）上下都有边缘压暗层，
  // 0.66 的亮度叠上去后地名读不出来；行程页地图更大、压暗层不同，保持原滤镜不传即可
  brighterTilesOnCompact?: boolean;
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

// 公网入口（nginx → frp 隧道）对瞬时并发很敏感：一次铺满整屏会同时发上百个瓦片请求，
// 边缘层会直接返回 503。这里限制同时进行中的瓦片请求数，把整屏请求摊开。
const MAX_CONCURRENT_TILE_REQUESTS = 8;
let activeTileRequests = 0;
const tileRequestQueue: Array<() => void> = [];

function acquireTileRequestSlot(): Promise<void> {
  if (activeTileRequests < MAX_CONCURRENT_TILE_REQUESTS) {
    activeTileRequests += 1;
    return Promise.resolve();
  }
  return new Promise<void>(resolve => {
    tileRequestQueue.push(() => {
      activeTileRequests += 1;
      resolve();
    });
  });
}

function releaseTileRequestSlot(): void {
  activeTileRequests = Math.max(0, activeTileRequests - 1);
  tileRequestQueue.shift()?.();
}

// 纯本地瓦片：清单命中才请求 /tiles 下的 WebP/PNG，未命中时先用上一级已托管瓦片的放大图铺底，
// 连上一级也没有就保留深色底。默认不请求任何第三方瓦片服务。
interface LocalTileLayerOptions extends L.TileLayerOptions {
  // 远端兜底（默认关闭）
  remoteFallback?: boolean;
  // 首次成功用上本地瓦片时回调，用于把版权署名改成「本地离线瓦片」
  onLocalTile?: () => void;
}

class LocalFirstTileLayer extends L.TileLayer {
  private localTiles: Set<string>;
  private remoteFallback: boolean;
  private onLocalTile?: () => void;

  constructor(localTiles: Set<string>, options?: LocalTileLayerOptions) {
    super('', options);
    this.localTiles = localTiles;
    this.remoteFallback = Boolean(options?.remoteFallback);
    this.onLocalTile = options?.onLocalTile;
  }

  // 向上找最近一张已托管瓦片：用于当前层级缺瓦片时先顶一张放大图
  private ancestor(coords: L.Coords) {
    for (let step = 1; step <= 5; step++) {
      const z = coords.z - step;
      if (z < 0) break;
      const x = coords.x >> step;
      const y = coords.y >> step;
      const key = `${z}/${x}/${y}`;
      if (this.localTiles.has(key)) {
        const scale = 1 << step;
        return { key, scale, dx: coords.x - x * scale, dy: coords.y - y * scale };
      }
    }
    return null;
  }

  private createImg(src: string, width: number, height: number) {
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('role', 'presentation');
    img.decoding = 'async';
    img.draggable = false;
    img.style.cssText = `position:absolute;left:0;top:0;display:block;width:${width}px;height:${height}px;`;
    img.src = src;
    return img;
  }

  protected createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const key = `${coords.z}/${coords.x}/${coords.y}`;
    const { x: tileW, y: tileH } = this.getTileSize();

    const tile = document.createElement('div');
    tile.className = 'trip-local-tile';
    tile.setAttribute('role', 'presentation');
    tile.style.overflow = 'hidden';
    // 瓦片 pane 上有 invert 滤镜，这里用白色底，反相后即为近 #0a0a0f 的深色底，
    // 本地瓦片解码完之前先给出可见底色，而不是纯黑空白。
    tile.style.background = '#ffffff';

    let settled = false;
    const callDone = () => {
      if (settled) return;
      settled = true;
      done(undefined, tile);
    };
    // Leaflet 的 .leaflet-tile 在 done 之前是 visibility:hidden，
    // 先放行才能让深色底/放大图立刻可见，真实瓦片随后再淡入替换。
    requestAnimationFrame(callDone);

    // 当前层级缺瓦片时，用上一级已托管瓦片的放大图顶替（不产生额外网络请求）
    const fillWithAncestor = () => {
      const found = this.ancestor(coords);
      if (!found) return;
      const img = this.createImg(
        `${LOCAL_TILE_ROOT}/${found.key}.webp`,
        tileW * found.scale,
        tileH * found.scale,
      );
      img.style.transform = `translate(-${found.dx * tileW}px, -${found.dy * tileH}px)`;
      img.onload = () => this.onLocalTile?.();
      tile.insertBefore(img, tile.firstChild);
    };

    const hasLocal = this.localTiles.has(key);
    const candidates: string[] = hasLocal ? [`${LOCAL_TILE_ROOT}/${key}.webp`, `${LOCAL_TILE_ROOT}/${key}.png`] : [];
    // 远端兜底默认关闭：清单未命中时不做任何外部请求
    if (this.remoteFallback) {
      const sub = ['a', 'b', 'c'][Math.abs(coords.x + coords.y) % 3];
      candidates.push(`https://${sub}.tile.openstreetmap.de/${key}.png`);
    }

    if (!hasLocal) fillWithAncestor();
    if (!candidates.length) return tile;

    // 公网入口（nginx → frp 隧道）在并发瓦片请求过高时会返回 503。
    // <img> 拿不到状态码，统一按瞬时故障处理：同一 URL 延迟重试一次再退化成放大铺底，
    // 否则首屏并发拉瓦片时容易看到一片放大/空白。
    let retries = 0;
    let current: HTMLImageElement | null = null;
    const loadAt = (index: number) => {
      const url = candidates[index];
      void acquireTileRequestSlot().then(() => {
        if (!tile.isConnected) {
          releaseTileRequestSlot();
          return;
        }
        let settledSlot = false;
        const releaseSlot = () => {
          if (settledSlot) return;
          settledSlot = true;
          releaseTileRequestSlot();
        };
        const el = this.createImg(url, tileW, tileH);
        el.style.opacity = '0';
        el.style.transition = 'opacity 180ms linear';
        if (current && current !== el) current.remove();
        current = el;
        el.onload = () => {
          releaseSlot();
          el.style.opacity = '1';
          if (url.startsWith(LOCAL_TILE_ROOT)) this.onLocalTile?.();
          callDone();
        };
        el.onerror = () => {
          releaseSlot();
          if (url.startsWith(LOCAL_TILE_ROOT) && retries < 1) {
            retries += 1;
            setTimeout(() => {
              if (!tile.isConnected) return;
              loadAt(index);
            }, 400 + Math.random() * 800);
            return;
          }
          el.remove();
          if (index + 1 < candidates.length) {
            loadAt(index + 1);
            return;
          }
          // 本地文件缺失（清单与实际不符）时退回放大图，同样不发外部请求
          if (hasLocal) fillWithAncestor();
          callDone();
        };
        tile.appendChild(el);
        // 极端情况（瓦片已被移出 DOM、请求悬挂）兜底释放槽位，避免队列卡死
        window.setTimeout(releaseSlot, 20000);
      });
    };
    loadAt(0);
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

// 取景签名：同一个 Day 内切换选中的活动（关联照片不同）也要重新取景
function fitKey(day: number, photos: string[] | null): string {
  return photos?.length ? `${day}|${[...photos].sort().join(',')}` : String(day);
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

// 活动页背景地图：纯本地瓦片（缺层级用放大图顶替），金色描点
export function TripActivitiesMap({
  points,
  track,
  activeDay,
  onSelectDay,
  fallbackCenter,
  noteArea,
  bottomInset,
  bottomInsetRatio,
  rightInset,
  topInset,
  clipTop,
  clipBottom,
  fitAllWhenIdle,
  showAllTracks,
  fitPadding = 0,
  maxFitZoom = 15,
  singlePointMaxZoom = null,
  activePhotos,
  pois,
  activePoiKey,
  onSelectPoi,
  brighterTilesOnCompact = false,
}: TripActivitiesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ marker: L.CircleMarker; day: number; photo: string }[]>([]);
  const poiMarkersRef = useRef<{ marker: L.CircleMarker; poi: TripMapPoi }[]>([]);
  const trackLayersRef = useRef<L.Polyline[]>([]);
  // 已执行过的轨迹淡入次数：首次进入立即显示，之后等飞行动画快结束时再淡入
  const trackFadeCountRef = useRef(0);
  const trackSegmentsByDayRef = useRef<Map<number, [number, number][][]>>(new Map());
  const refitRef = useRef<() => void>(() => {});
  const fitDayRef = useRef<(day: number, animate: boolean) => void>(() => {});
  // 挂载瓦片层的动作：延迟到首次取景之后再执行，见地图初始化处的说明
  const attachTilesRef = useRef<(() => void) | null>(null);
  // 上一次取景的「Day + 选中活动」签名：同一 Day 内切换活动也要重新取景
  const lastFitKeyRef = useRef<string | null>(null);
  const fitTimerRef = useRef<number | null>(null);
  const activeDayRef = useRef(activeDay);
  // 选中的活动关联照片：非空时只有这些照片点位算作高亮/纳入取景
  const activePhotosRef = useRef<string[] | null>(activePhotos ?? null);
  // 上一次选中的打卡点位：由有变无＝取消选中，需要回总览取景
  const lastPoiKeyRef = useRef<string | null>(null);
  const onSelectDayRef = useRef(onSelectDay);
  const onSelectPoiRef = useRef(onSelectPoi);
  const activePoiKeyRef = useRef<string | null>(activePoiKey ?? null);
  const noteAreaRef = useRef(Boolean(noteArea));
  const pointsRef = useRef(points);
  const poisRef = useRef(pois);
  const fallbackCenterRef = useRef(fallbackCenter);
  const localTilesRef = useRef<Set<string>>(new Set());
  const bottomInsetRef = useRef<number | null>(bottomInset ?? null);
  const bottomInsetRatioRef = useRef<number | null>(bottomInsetRatio ?? null);
  const rightInsetRef = useRef<number>(rightInset ?? 0);
  const topInsetRef = useRef<number | null>(topInset ?? null);
  // 单条活动取景：额外留白与最大缩放（活动集用它放大取景范围）
  const fitPaddingRef = useRef<number>(fitPadding ?? 0);
  const maxFitZoomRef = useRef<number>(maxFitZoom ?? 15);
  const singlePointMaxZoomRef = useRef<number | null>(singlePointMaxZoom ?? null);
  const fitAllRef = useRef(fitAllWhenIdle ?? false);
  const didFitRef = useRef(false);
  const isCompactRef = useRef(false);
  const brighterTilesRef = useRef(brighterTilesOnCompact);
  const [mapReady, setMapReady] = useState(false);
  // 至少一张瓦片来自 /tiles：版权署名额外注明本地离线瓦片
  const [usingLocalTiles, setUsingLocalTiles] = useState(false);

  useEffect(() => {
    brighterTilesRef.current = brighterTilesOnCompact;
  }, [brighterTilesOnCompact]);

  useEffect(() => {
    activeDayRef.current = activeDay;
  }, [activeDay]);

  useEffect(() => {
    activePhotosRef.current = activePhotos ?? null;
  }, [activePhotos]);

  useEffect(() => {
    onSelectDayRef.current = onSelectDay;
  }, [onSelectDay]);

  useEffect(() => {
    onSelectPoiRef.current = onSelectPoi;
  }, [onSelectPoi]);

  useEffect(() => {
    noteAreaRef.current = Boolean(noteArea);
    if (mapReady) refitRef.current();
  }, [noteArea, mapReady]);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    poisRef.current = pois;
  }, [pois]);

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
    singlePointMaxZoomRef.current = singlePointMaxZoom ?? null;
    if (mapReady) refitRef.current();
  }, [fitPadding, maxFitZoom, singlePointMaxZoom, mapReady]);

  // 初始化地图：先读本地瓦片清单；清单不可用时退化为深色底 + 放大图，不请求外部瓦片
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let map: L.Map | null = null;
    let observer: ResizeObserver | null = null;
    let abort: AbortController | null = null;

    // 浅色 OSM 瓦片做深色化处理，贴合站点深色风格。
    // 桌面（lg 及以上）滤镜：反相 + 降饱和压到近 #0a0a0f 的深色底。
    // brightness 0.66（原 0.42）把地名从近黑的暗灰抬到可读的中间灰，陆地/水系/等高线也能看出层次；
    // contrast 1.04 让反相后的暗部保留边界而不发灰，整体仍是深色暗金基调，不向亮色地图靠。
    // 手机 / 平板（< lg）在活动页另用一档更亮的滤镜（brighterTilesOnCompact）：
    // 那块地图只有 38svh、上下还有边缘渐变，brightness 0.66 叠上去后地名几乎读不出来，
    // 因此把亮度抬到 0.95、少降一点饱和；行程页地图不传该开关，仍是 0.66。
    // 滤镜只挂在瓦片 pane 上，轨迹图层、点位与浮层都不受影响。
    const TILE_FILTER_WIDE = 'invert(1) grayscale(0.82) brightness(0.66) saturate(0.5) contrast(1.04)';
    const TILE_FILTER_COMPACT = 'invert(1) grayscale(0.7) brightness(0.95) saturate(0.55) contrast(1.05)';
    let tilePane: HTMLElement | undefined = undefined;
    const applyTileStyle = () => {
      isCompactRef.current = window.innerWidth < 768;
      if (!tilePane) return;
      // 断点与移动端压暗层一致（lg = 1024px），避免 768–1023 用「桌面滤镜 + 移动端压暗」；
      // 只有活动页的小地图才会打开 brighterTilesOnCompact，行程页仍是原来的 0.66
      tilePane.style.filter =
        brighterTilesRef.current && window.innerWidth < 1024 ? TILE_FILTER_COMPACT : TILE_FILTER_WIDE;
      tilePane.style.opacity = '1';
    };

    (async () => {
      const localTiles = new Set<string>();
      try {
        abort = new AbortController();
        const timer = window.setTimeout(() => abort?.abort(), 2500);
        // 带版本参数的清单走 7 天 immutable 长缓存，重复进入不再产生请求；
        // 瓦片更新时版本参数变化，直接换一个新 URL 拿新清单
        const res = await fetch(TILES_MANIFEST_URL, { signal: abort.signal });
        window.clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.tiles)) {
            for (const key of data.tiles) if (typeof key === 'string') localTiles.add(key);
          }
        }
      } catch {
        // 清单不可用时保持空集合：退化为深色底 + 放大图，不发外部请求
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
      // 瓦片压暗完全由 tilePane 的滤镜完成（不再用半透明叠加），
      // 底色 #0a0a0f：本地瓦片解码完之前，地图区域是可见的深色底而不是纯黑空白
      map.getContainer().style.background = '#0a0a0f';

      // 初始直接落在当天第一个点附近：这只是给 map 一个能放图层的视野，
      // 瓦片层还没挂（见下方 attachTiles），所以这里的层级不会产生任何瓦片请求
      const initial = pointsRef.current.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      const first = initial.find(p => p.day === activeDayRef.current) ?? initial[0];
      // 总览态（fitAll）不跳到第一个点：先落在兜底视野（同一轮 effect 内就会被 fitBounds 接管），
      // 避免「先放大到某个点再拉回全览」的闪烁。
      // Leaflet 必须先有初始视野才能操作图层（否则描点 setStyle 会报错），所以这里仍需一次 setView。
      if (fitAllRef.current && first) {
        map.setView(fallbackCenterRef.current ?? [23.05, 115.5], 9);
      } else if (first) {
        map.setView([first.lat, first.lng], 12);
      } else {
        map.setView(fallbackCenterRef.current ?? [23.05, 115.5], 9);
      }

      // 轨迹专用 pane：位于瓦片(200)之上、描点 overlay(400) 之下
      const trackPane = map.createPane('tripTrackPane');
      trackPane.style.zIndex = '380';
      trackPane.style.pointerEvents = 'none';

      // 单层 LocalFirstTileLayer，避免 placeholder + main 双瓦片同 z/x/y 重复请求。
      // 但挂载时机推到「首次取景之后」（attachTiles）：GridLayer 在 addTo 的瞬间就会按当时的视野
      // 请求一层瓦片，若这时视野还是上面估算的初始层级，随后 fitBounds 再跳到最终取景，
      // 首帧就会先铺一层默认 zoom 的瓦片再切到最终层级（桌面端表现为闪一下）。
      // 改后：首帧视野照旧设置（Leaflet 必须先有视野才能放图层），但没有瓦片层，
      // 中间层级不会发出任何请求，最终取景落到哪里就只请求哪一层。
      let tilesAttached = false;
      const attachTiles = () => {
        if (tilesAttached || !map) return;
        tilesAttached = true;
        new LocalFirstTileLayer(localTiles, {
          minZoom: 3,
          maxZoom: 19,
          detectRetina: false,
          updateWhenIdle: true,
          keepBuffer: 4,
          remoteFallback: REMOTE_TILE_FALLBACK,
          onLocalTile: () => setUsingLocalTiles(true),
        }).addTo(map);
        applyTileStyle();
      };
      attachTilesRef.current = attachTiles;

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
      attachTilesRef.current = null;
      map?.remove();
      mapRef.current = null;
      markersRef.current = [];
      poiMarkersRef.current = [];
    };
  }, []);

  // 重建点位并取景
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current = [];
    poiMarkersRef.current.forEach(({ marker }) => marker.remove());
    poiMarkersRef.current = [];

    const valid = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const validPois = (pois ?? []).filter(
      p => Number.isFinite(p.lat) && Number.isFinite(p.lng),
    );
    if (!valid.length && !validPois.length) {
      // 没有点位就不会取景：此时直接挂上瓦片层，保持初始视野可见
      attachTilesRef.current?.();
      return;
    }

    // 高亮口径：选中活动时只看它自己关联的照片点位；未选中时按 Day 高亮
    const isPointActive = (point: TripMapPointLike) => {
      const photos = activePhotosRef.current;
      if (photos) return photos.includes(point.photo ?? '');
      return point.day === activeDayRef.current;
    };
    // 打卡点位：选中该打卡点，或（没有选中活动时）所属 Day 为当天
    const isPoiActive = (poi: TripMapPoi) =>
      activePoiKeyRef.current === poi.key ||
      (activePhotosRef.current == null && poi.day === activeDayRef.current);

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
      styleMarker(marker, isPointActive(point));
      return { marker, day: point.day, photo: point.photo ?? '' };
    });

    poiMarkersRef.current = validPois.map(poi => {
      const marker = L.circleMarker([poi.lat, poi.lng], {
        radius: 4,
        color: GOLD_STROKE_DIM,
        weight: 0.8,
        fillColor: GOLD_DIM,
        fillOpacity: 0.45,
        interactive: true,
        className: 'trip-marker-gold',
      });
      marker.on('click', () => onSelectPoiRef.current?.(poi.key));
      marker.addTo(map);
      styleMarker(marker, isPoiActive(poi));
      return { marker, poi };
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
      const fitPad = fitPaddingRef.current;
      const explicitTop = topInsetRef.current;
      // 左上角有活动条目区时按它的真实占位预留安全区
      const hasNote = explicitTop == null && noteAreaRef.current;
      // 手机端条目区是底部横向卡片条：顶部安全区固定为顶部导航高度，
      // 底部安全区由外部按实测的「卡片条 + 标题块」高度传入
      let topInset = explicitTop ?? (isCompact ? 96 : hasNote ? 96 : 72);
      // 底部：外部计算的安全区优先，其次按外部比例（浮层抽屉），最后按内置比例 + 最小兜底
      let bottomInset = bottomInsetRef.current;
      if (bottomInset == null) {
        const ratio = bottomInsetRatioRef.current;
        const rawBottom = Math.round(
          size.y * (ratio != null ? ratio : isCompact ? 0.46 : hasNote ? 0.1 : 0.3),
        );
        bottomInset = Math.min(rawBottom, Math.max(40, size.y - topInset - 120));
      }

      // 条目区占位：桌面端它只占左侧一列 → 取景改用右侧那一列（左内缩 = 列表右缘），
      // 不再压缩上下空间。手机端的条目区在底部，不占左内缩。
      let leftInset = 0;
      if (!isCompact && explicitTop == null && hasNote && typeof document !== 'undefined') {
        const note = document.querySelector('[data-hiking-note-content]');
        const rect = note?.getBoundingClientRect();
        if (rect && rect.height > 0) leftInset = Math.round(rect.right + 16);
      }
      const padX = (isCompact ? 24 : 64) + fitPad + leftInset;
      // 右侧内缩只来自外部面板（rightInset），不随左侧条目列一起加宽，避免左右都对半留白
      const padRight = (isCompact ? 24 : 64) + fitPad + rightInsetRef.current;
      // 兜底：上下安全区之和不能吃掉整块地图
      topInset = Math.min(topInset, Math.max(0, size.y - 120));
      bottomInset = Math.min(bottomInset, Math.max(40, size.y - topInset - 120));

      if (fitPoints.length === 1 || (maxLng - minLng < 0.002 && maxLat - minLat < 0.002)) {
        // 单点取景不跟着轨迹的最大缩放一起放大：活动集里 13 只够看清周边路网，
        // 再放大（15）会把点位周围压成一片细节，看不出在哪
        const pointZoom = Math.min(maxFitZoomRef.current, singlePointMaxZoomRef.current ?? maxFitZoomRef.current);
        const center: [number, number] = [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
        // 手机端可视带被上下安全区夹住：把单点放到带子中间，而不是整屏中间
        const target: [number, number] | L.LatLng = isCompact
          ? (() => {
              const zoom = pointZoom;
              const offsetY = (topInset - bottomInset) / 2;
              const offsetX = (padX - padRight) / 2;
              return map.unproject(map.project(center, zoom).subtract([offsetX, offsetY]), zoom);
            })()
          : center;
        if (animate) map.flyTo(target, pointZoom, { duration: 0.8, easeLinearity: 0.25 });
        else map.setView(target, pointZoom, { animate: false });
        return;
      }

      const bounds = L.latLngBounds([minLat, minLng], [maxLat, maxLng]);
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

    // 按 Day 取景；「全部」总览时退化为全部点位 + 全部轨迹 + 全部打卡点
    const fitDay = (day: number, animate: boolean) => {
      const photos = activePhotosRef.current;
      // 选中活动时取景只包住该活动的轨迹与该活动关联的照片点，不带上同一天的其他点位
      const dayPoints = valid.filter(
        p => p.day === day && (!photos || photos.includes(p.photo ?? '')),
      );
      // 选中活动时取景只跟「该活动轨迹 + 该活动关联照片」走；当天的打卡点可能离得很远（比如住宿点），
      // 并进来会把轨迹挤到画面角落，因此这时不纳入打卡点
      const dayPois = photos ? [] : validPois.filter(p => p.day === day);
      const trackLines = trackSegmentsByDayRef.current.get(day) ?? [];
      if (!dayPoints.length && !dayPois.length && !trackLines.length) {
        if (!fitAllRef.current) return;
        const all: Array<{ lat: number; lng: number }> = [...valid, ...validPois];
        for (const segments of trackSegmentsByDayRef.current.values()) {
          for (const segment of segments) {
            for (const [lat, lng] of segment) all.push({ lat, lng });
          }
        }
        fitTo(day, all, animate);
        return;
      }
      // 取景同时包住当天点位、当天打卡点与当天轨迹，三者不互相挤出画面
      const fitPoints: Array<{ lat: number; lng: number }> = [
        ...dayPoints,
        ...dayPois,
        ...(trackLines.length
          ? trackLines.flatMap(segment => segment.map(([lat, lng]) => ({ lat, lng })))
          : []),
      ];
      fitTo(day, fitPoints, animate);
    };

    fitDayRef.current = fitDay;
    refitRef.current = () => fitDay(activeDayRef.current, false);
    // 首次挂载直接取景；轨迹后到（活动集懒加载）时用动画补一次，避免硬切
    const firstFit = !didFitRef.current;
    fitDay(activeDayRef.current, !firstFit);
    didFitRef.current = true;
    lastFitKeyRef.current = fitKey(activeDayRef.current, activePhotosRef.current);
    // 视野已定，这时候才挂瓦片层：只按最终取景请求一层瓦片，不再先铺默认层级再切层级
    attachTilesRef.current?.();
  }, [points, pois, mapReady, track]);

  // 左上角条目列表（运动/打卡）出现或高度变化时重新取景：
  // 设置晚于地图加载、或条目增删都会改变高度，否则首次取景按旧高度把轨迹塞到列表下面
  useEffect(() => {
    if (!noteArea || typeof document === 'undefined') return;
    const el = document.querySelector('[data-hiking-note-content]');
    if (!el) return;
    let lastHeight = Math.round(el.getBoundingClientRect().height);
    if (lastHeight > 0 && refitRef.current) refitRef.current();
    const observer = new ResizeObserver(entries => {
      const height = Math.round(entries[0]?.contentRect.height ?? 0);
      if (Math.abs(height - lastHeight) < 4) return;
      lastHeight = height;
      refitRef.current?.();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [noteArea]);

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

  // Day/选中活动 高亮联动 + 缩放到该活动范围（手动触发，不自动取景）
  useEffect(() => {
    const photos = activePhotosRef.current;
    markersRef.current.forEach(({ marker, day, photo }) => {
      styleMarker(marker, photos ? photos.includes(photo) : day === activeDay);
    });
    poiMarkersRef.current.forEach(({ marker, poi }) => {
      styleMarker(
        marker,
        activePoiKeyRef.current === poi.key || (photos == null && poi.day === activeDay),
      );
    });
    const key = fitKey(activeDay, photos);
    if (activePoiKey) {
      // 打卡点位选中时相机归「飞到该点」管，这里只记下签名，避免随后被总览取景抢走
      lastFitKeyRef.current = key;
    } else if (lastFitKeyRef.current !== key) {
      if (fitTimerRef.current) window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = window.setTimeout(() => {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        fitDayRef.current(activeDay, !reduced);
        lastFitKeyRef.current = key;
        fitTimerRef.current = null;
      }, 0);
    }
    return () => {
      if (fitTimerRef.current) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    };
  }, [activeDay, activePhotos, activePoiKey]);

  // 打卡点位选中：高亮并飞到该点（右侧有浮层时把点位向左让开半个面板宽度）。
  // 只随选中项变化飞行，设置保存导致 pois 重建时不重复飞行动画。
  useEffect(() => {
    activePoiKeyRef.current = activePoiKey ?? null;
    const map = mapRef.current;
    if (!map) return;
    poiMarkersRef.current.forEach(({ marker, poi }) => {
      styleMarker(
        marker,
        activePoiKeyRef.current === poi.key ||
          (activePhotosRef.current == null && poi.day === activeDayRef.current),
      );
    });
    if (!activePoiKey || !mapReady) {
      // 取消选中打卡点：回到总览的 fitAll 取景（有选中活动时由活动取景接管）
      if (!activePoiKey && lastPoiKeyRef.current && !activePhotosRef.current?.length) {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        fitDayRef.current(0, !reduced);
        lastFitKeyRef.current = fitKey(0, activePhotosRef.current);
      }
      lastPoiKeyRef.current = null;
      return;
    }
    lastPoiKeyRef.current = activePoiKey;
    const poi = (poisRef.current ?? []).find(item => item.key === activePoiKey);
    if (!poi || !Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const zoom = Math.min(maxFitZoomRef.current, 14);
    const offset = rightInsetRef.current / 2;
    // 手机端可视带被上下安全区夹住：把点位放到带子中间，而不是整屏中间（桌面端不偏移）
    const offsetY = isCompactRef.current
      ? ((bottomInsetRef.current ?? Math.round(map.getSize().y * 0.46)) -
          (topInsetRef.current ?? 96)) /
        2
      : 0;
    const center = map.unproject(
      map.project([poi.lat, poi.lng], zoom).add([offset, offsetY]),
      zoom,
    );
    if (reduced) map.setView(center, zoom, { animate: false });
    else map.flyTo(center, zoom, { duration: 0.8, easeLinearity: 0.25 });
  }, [activePoiKey, mapReady]);

  // 移动端可视带上下边缘羽化：遮罩坐标系是整屏（容器仍是 inset-0），
  // 按 clipTop / clipBottom 在带子上下各做 24px 渐隐，观感与照片/视频舞台带的羽化同级。
  // 桌面两端都为 null，不写 mask。
  const BAND_FADE = 24;
  let bandMask: string | undefined;
  if (clipTop != null || clipBottom != null) {
    const top = clipTop ?? 0;
    const bottom = clipBottom ?? 0;
    bandMask = `linear-gradient(to bottom, transparent ${top}px, #000 ${top + BAND_FADE}px, #000 calc(100% - ${bottom + BAND_FADE}px), transparent calc(100% - ${bottom}px))`;
  }

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0a0a0f]">
      <style>{`
        .trip-activities-map { pointer-events: none; }
        .trip-activities-map .leaflet-interactive { pointer-events: auto; cursor: pointer; }
        .trip-marker-gold { filter: drop-shadow(0 0 3px rgba(232,200,122,0.8)) drop-shadow(0 0 9px rgba(232,200,122,0.35)); }
        .trip-marker-gold-active { filter: drop-shadow(0 0 5px rgba(255,238,180,0.95)) drop-shadow(0 0 14px rgba(232,200,122,0.65)); }
        .trip-marker-gold.trip-marker-compact { filter: drop-shadow(0 0 2px rgba(232,200,122,0.5)) drop-shadow(0 0 5px rgba(232,200,122,0.25)); }
        .trip-marker-gold-active.trip-marker-compact { filter: drop-shadow(0 0 3px rgba(255,238,180,0.7)) drop-shadow(0 0 8px rgba(232,200,122,0.4)); }
        .trip-track-gold { filter: drop-shadow(0 0 1px rgba(0,0,0,0.95)) drop-shadow(0 0 4px rgba(255,238,180,0.85)) drop-shadow(0 0 12px rgba(232,200,122,0.6)); }
        .trip-track-gold-dim { filter: drop-shadow(0 0 1px rgba(0,0,0,0.9)) drop-shadow(0 0 3px rgba(232,200,122,0.55)) drop-shadow(0 0 9px rgba(232,200,122,0.28)); }
        .trip-track-glow { filter: drop-shadow(0 0 6px rgba(232,200,122,0.35)); }
      `}</style>
      <div
        ref={containerRef}
        className="trip-activities-map absolute inset-0 z-0"
        style={{
          isolation: 'isolate',
          // 移动端：只保留「顶部导航下方 → 卡片条上沿」这条可视带，
          // 容器尺寸仍是整屏，取景的像素空间与视口坐标保持一致
          clipPath:
            clipTop != null || clipBottom != null
              ? `inset(${clipTop ?? 0}px 0 ${clipBottom ?? 0}px 0)`
              : undefined,
          // 带子上下边缘 24px 羽化；与 clipPath 共用整屏坐标系
          maskImage: bandMask,
          WebkitMaskImage: bandMask,
        }}
      />

      {/* 极简版权署名（OSM 要求）；Day 切换由底部轮播完成 */}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="pointer-events-auto absolute bottom-1 right-3 z-20 text-[9px] text-white/30 transition-colors hover:text-white/60 md:bottom-1.5 md:right-6"
        style={clipBottom != null ? { bottom: clipBottom + 4 } : undefined}
      >
        {usingLocalTiles ? TILE_ATTRIBUTION_LOCAL : TILE_ATTRIBUTION}
      </a>
    </div>
  );
}
