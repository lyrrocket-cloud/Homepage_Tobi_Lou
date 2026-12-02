'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
  Line,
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

function getGeoCenter(geo: any): [number, number] | null {
  if (geo.bbox && geo.bbox.length === 4) {
    return [(geo.bbox[0] + geo.bbox[2]) / 2, (geo.bbox[1] + geo.bbox[3]) / 2];
  }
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

function computeInitView(t: TripData, compact: boolean): { center: [number, number]; scale: number } {
  const coords = t.days.filter(d => d.coords[0] !== 0 || d.coords[1] !== 0).map(d => d.coords);
  if (coords.length === 0) return { center: [104, 35], scale: compact ? 600 : 200 };
  if (coords.length === 1) return { center: coords[0] as [number, number], scale: compact ? 3200 : 800 };
  const lngs = coords.map(c => c[0]);
  const lats = coords.map(c => c[1]);
  const center: [number, number] = [
    (Math.min(...lngs) + Math.max(...lngs)) / 2,
    (Math.min(...lats) + Math.max(...lats)) / 2,
  ];
  // 计算范围决定缩放
  const lngSpan = Math.max(0.5, Math.max(...lngs) - Math.min(...lngs));
  const latSpan = Math.max(0.5, Math.max(...lats) - Math.min(...lats));
  const span = Math.max(lngSpan, latSpan);
  // span 0.5° ≈ scale 3200, span 2° ≈ scale 1600, span 100° ≈ scale 200
  const base = compact ? 3200 : 800;
  const scale = Math.max(compact ? 800 : 200, Math.min(compact ? 5000 : 1500, base / Math.sqrt(span)));
  return { center, scale: Math.round(scale) };
}

export function TripMap({ trip, activeDayIndex = -1, onDayClick, className = '', compact = false }: TripMapProps) {
  const [mapData, setMapData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 800, h: 500 });
  const [view, setView] = useState<{ center: [number, number]; scale: number }>(() => computeInitView(trip, compact));

  // 加载地图
  useEffect(() => {
    fetch(WORLD_MAP_URL)
      .then(r => r.json())
      .then(data => setMapData(data))
      .catch(err => console.error('[TripMap] 地图加载失败:', err))
      .finally(() => setLoading(false));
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

  // activeDayIndex → 切换 view
  useEffect(() => {
    if (activeDayIndex >= 0 && activeDayIndex < trip.days.length) {
      const day = trip.days[activeDayIndex];
      setView({
        center: day.coords,
        scale: compact ? 3600 : 1200,
      });
    } else {
      setView(computeInitView(trip, compact));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDayIndex, compact, trip]);

  // 手动投影 — 和 ComposableMap projectionConfig 完全一致，用于地名标签坐标转换
  const d3Proj = useMemo(() => {
    return geoMercator()
      .center(view.center)
      .scale(view.scale)
      .translate([size.w / 2, size.h / 2]);
  }, [view.center, view.scale, size.w, size.h]);

  if (loading || !mapData) {
    return (
      <div className={`w-full h-full bg-transparent flex items-center justify-center ${className}`}>
        <div className="text-[#CEA472]/60 text-sm animate-pulse">地图加载中...</div>
      </div>
    );
  }

  const days = trip.days;
  const geos: any[] = mapData?.objects?.countries?.geometries || [];

  // 标签字号随 scale 自动调整（scale 越大，地图越大，字号也应该大）
  // scale 2000 → 字号 10, scale 500 → 字号 6
  const labelFont = Math.max(5, Math.min(compact ? 11 : 13, Math.round(5 + view.scale / 400)));
  const labelStrokeW = compact ? 1.8 : 2.2;

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className}`}>
      <ComposableMap
        projection="geoMercator"
        projectionConfig={{ center: view.center, scale: view.scale }}
        width={size.w}
        height={size.h}
        className="w-full h-full"
        style={{ background: 'transparent' }}
      >
        {/* 底图 */}
        <Geographies geography={mapData}>
          {({ geographies }) => (
            <>
              {geographies.map((geo) => {
                const geoKey = geo.rsmKey || String(geo.id);
                const isIceland = geo.properties?.name === 'Iceland';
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
          const isActive = activeDayIndex === i || activeDayIndex === i + 1;
          return (
            <Line
              key={`seg-${i}`}
              from={day.coords}
              to={next.coords}
              stroke={drawUpTo ? '#CEA472' : 'rgba(206, 164, 114, 0.18)'}
              strokeWidth={isActive ? 2.5 : 1.4}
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
                stroke="#CEA472"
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
      </ComposableMap>

      {/* 地理名称标签 — 独立 SVG overlay，用完全相同的 d3Proj 投影 */}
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
          // 只渲染可见区域内的 + 周围 buffer
          if (x < -80 || x > size.w + 80 || y < -80 || y > size.h + 80) return null;
          const name: string = geo.properties?.name || '';
          if (!name || name.length > 18) return null;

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
                stroke: 'rgba(0, 0, 0, 0.9)',
                strokeWidth: labelStrokeW,
                strokeLinejoin: 'round',
                fill: 'rgba(255, 255, 255, 0.9)',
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
