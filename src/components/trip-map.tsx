'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
  Line,
  ZoomableGroup,
} from 'react-simple-maps';
import { geoMercator } from 'd3-geo';
import type { TripData } from '@/lib/trips';

interface TripMapProps {
  trip: TripData;
  activeDayIndex?: number;
  onDayClick?: (index: number) => void;
  className?: string;
  compact?: boolean;
}

const WORLD_MAP_URL = '/data/world-110m.json';

function getGeoCentroid(geo: any): [number, number] | null {
  const g = geo.geometry;
  if (!g) return null;
  let ring: number[][] = [];
  if (g.type === 'Polygon') ring = g.coordinates[0];
  else if (g.type === 'MultiPolygon') ring = g.coordinates[0][0];
  if (!ring.length) return null;
  let sx = 0, sy = 0;
  for (const p of ring) { sx += p[0]; sy += p[1]; }
  return [sx / ring.length, sy / ring.length];
}

// 从 GeoJSON bbox 取更精确的中心（如果 available）
function getGeoCenter(geo: any): [number, number] | null {
  if (geo.bbox && geo.bbox.length === 4) {
    return [(geo.bbox[0] + geo.bbox[2]) / 2, (geo.bbox[1] + geo.bbox[3]) / 2];
  }
  return getGeoCentroid(geo);
}

export function TripMap({ trip, activeDayIndex = -1, onDayClick, className = '', compact = false }: TripMapProps) {
  const [mapData, setMapData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [islandGeoId, setIslandGeoId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 800, h: 500 });
  // 当前 view（给 ZoomableGroup）— 随 activeDayIndex 即时变化，无动画
  const [view, setView] = useState<{ center: [number, number]; zoom: number }>(() => initView(trip, compact));

  function initView(t: TripData, cp: boolean): { center: [number, number]; zoom: number } {
    if (cp) {
      // compact 默认 overview
      const coords = t.days.filter(d => d.coords[0] !== 0 || d.coords[1] !== 0).map(d => d.coords);
      if (coords.length <= 1 && coords[0]) return { center: coords[0] as [number, number], zoom: 8 };
      const lngs = coords.map(c => c[0]);
      const lats = coords.map(c => c[1]);
      return { center: [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2], zoom: 7 };
    }
    return { center: [114.1, 22.45], zoom: 1 };
  }

  // 加载地图
  useEffect(() => {
    const fetchMap = async () => {
      try {
        const r = await fetch(WORLD_MAP_URL);
        if (!r.ok) throw new Error('地图数据加载失败');
        const data = await r.json();
        setMapData(data);
        if (data?.objects?.countries?.geometries) {
          const iceland = data.objects.countries.geometries.find(
            (g: any) => g.properties?.name === 'Iceland'
          );
          if (iceland) setIslandGeoId(iceland.id || iceland.rsmKey || null);
        }
      } catch (err) {
        console.error('[TripMap] 地图加载失败:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchMap();
  }, []);

  // 容器尺寸
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      const cr = entries[0].contentRect;
      setSize({ w: cr.width || 800, h: cr.height || 500 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // activeDayIndex 变化 → 直接 set view（无动画）
  useEffect(() => {
    if (activeDayIndex >= 0 && activeDayIndex < trip.days.length) {
      const day = trip.days[activeDayIndex];
      // compact 模式：放大更多看城市级
      const zoom = compact ? 10 : 6;
      setView({ center: day.coords, zoom });
    } else {
      // overview
      setView(initView(trip, compact));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDayIndex, compact, trip]);

  if (loading || !mapData) {
    return (
      <div className={`w-full h-full bg-transparent flex items-center justify-center ${className}`}>
        <div className="text-[#CEA472]/60 text-sm animate-pulse">地图加载中...</div>
      </div>
    );
  }

  const days = trip.days;
  const geos: any[] = mapData?.objects?.countries?.geometries || [];

  // 根据当前 view.zoom 决定 label 字号（zoom 越大字越大）
  const labelFont = Math.max(6, Math.min(compact ? 10 : 12, 6 + view.zoom));
  const labelStrokeW = compact ? 2 : 2.4;

  // 手动投影实例 — 和 ZoomableGroup 同样的投影配置，用于计算标签/Marker 屏幕坐标
  // ZoomableGroup 内部 projection = geoMercator().center(center).scale(scale * zoom).translate([w/2, h/2])
  // 其中 scale = 默认 500 / map.getScale()... 实际 react-simple-maps ZoomableGroup 的实现是：
  // scale = projection.scale() * zoom, 所以我们要手动模拟
  const baseScale = compact ? 1200 : 800;
  const d3Proj = useMemo(() => {
    return geoMercator()
      .center(view.center)
      .scale(baseScale * view.zoom)
      .translate([size.w / 2, size.h / 2]);
  }, [view.center, view.zoom, size, baseScale]);

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className}`}>
      <ComposableMap
        projection="geoMercator"
        projectionConfig={{ center: view.center, scale: baseScale }}
        width={size.w}
        height={size.h}
        className="w-full h-full"
        style={{ background: 'transparent' }}
      >
        <ZoomableGroup
          zoom={view.zoom}
          center={view.center}
          translateExtent={[[-10000, -10000], [10000, 10000]]}
        >
          {/* 底图 — 增强对比度 */}
          <Geographies geography={mapData}>
            {({ geographies }) => (
              <>
                {geographies.map((geo) => {
                  const geoKey = geo.rsmKey || String(geo.id);
                  const isIceland = islandGeoId ? geoKey === islandGeoId : (geo.properties?.name === 'Iceland');
                  return (
                    <Geography
                      key={geoKey}
                      geography={geo}
                      style={{
                        default: {
                          fill: isIceland ? 'rgba(206, 164, 114, 0.35)' : 'rgba(220, 220, 230, 0.22)',
                          stroke: isIceland ? 'rgba(206, 164, 114, 0.7)' : 'rgba(255, 255, 255, 0.45)',
                          strokeWidth: isIceland ? 0.9 : 0.55,
                          outline: 'none',
                        },
                        hover: {
                          fill: isIceland ? 'rgba(206, 164, 114, 0.5)' : 'rgba(230, 230, 240, 0.3)',
                          outline: 'none',
                        },
                        pressed: { outline: 'none' },
                      }}
                    />
                  );
                })}
              </>
            )}
          </Geographies>

          {/* 轨迹线 */}
          {days.slice(0, -1).map((day, i) => {
            const next = days[i + 1];
            const drawUpTo = activeDayIndex >= i;
            const isActiveSegment = activeDayIndex === i || activeDayIndex === i + 1;
            return (
              <Line
                key={`seg-${i}`}
                from={day.coords}
                to={next.coords}
                stroke={drawUpTo ? '#CEA472' : 'rgba(206, 164, 114, 0.18)'}
                strokeWidth={isActiveSegment ? 2.5 : 1.4}
                strokeLinecap="round"
              />
            );
          })}

          {/* Day 标记 */}
          {days.map((day, i) => {
            const isActive = activeDayIndex === i;
            const isSeen = activeDayIndex >= i;
            return (
              <Marker
                key={`day-${i}`}
                coordinates={day.coords}
                onClick={() => onDayClick?.(i)}
                style={{ default: { cursor: 'pointer' }, hover: { cursor: 'pointer' } }}
              >
                {isActive && (
                  <>
                    <circle r={compact ? 10 : 14} fill="#CEA472" opacity={0.18} />
                    <circle r={compact ? 6 : 9} fill="none" stroke="#CEA472" strokeWidth={1.5} opacity={0.55} />
                  </>
                )}
                <circle
                  r={compact ? (isActive ? 4 : 3) : (isActive ? 6 : 4.5)}
                  fill={isActive ? '#CEA472' : isSeen ? '#0a0a0f' : 'rgba(10,10,15,0.4)'}
                  stroke={isActive ? '#CEA472' : '#CEA472'}
                  strokeWidth={1.8}
                />
                <text
                  textAnchor="middle"
                  y={compact ? -7 : -9}
                  fill={isActive ? '#CEA472' : isSeen ? '#CEA472' : 'rgba(206,164,114,0.5)'}
                  fontSize={compact ? (isActive ? 7 : 6) : (isActive ? 10 : 8)}
                  fontWeight={700}
                  fontFamily="inherit"
                  style={{ pointerEvents: 'none' }}
                >
                  {day.index}
                </text>
              </Marker>
            );
          })}
        </ZoomableGroup>
      </ComposableMap>

      {/* 地理名称标签（用独立 d3 投影，叠加在 SVG 上层） */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox={`0 0 ${size.w} ${size.h}`}
        preserveAspectRatio="none"
      >
        {geos.map((geo: any) => {
          const center = getGeoCenter(geo);
          if (!center) return null;
          const projected = d3Proj(center as [number, number]);
          if (!projected) return null;
          const [x, y] = projected;
          if (x < -60 || x > size.w + 60 || y < -60 || y > size.h + 60) return null;
          const name: string = geo.properties?.name || '';
          if (!name || name.length > 20) return null;

          return (
            <text
              key={`lbl-${geo.id || geo.rsmKey}`}
              x={x}
              y={y}
              textAnchor="middle"
              style={{
                fontFamily: 'inherit',
                fontSize: labelFont,
                fontWeight: 500,
                letterSpacing: 0.3,
                paintOrder: 'stroke',
                stroke: 'rgba(0, 0, 0, 0.85)',
                strokeWidth: labelStrokeW,
                strokeLinejoin: 'round',
                fill: 'rgba(255, 255, 255, 0.85)',
              }}
            >
              {name}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
