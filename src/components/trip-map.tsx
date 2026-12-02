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

function buildDayProjection(
  day: TripData['days'][number],
  compact: boolean,
  hasMultiple: boolean
): { center: [number, number]; scale: number } {
  const [lng, lat] = day.coords;
  const baseScale = compact ? 2600 : 1600;
  const zoomBonus = hasMultiple ? 0 : 300;
  return { center: [lng, lat], scale: baseScale + zoomBonus };
}

function buildOverviewProjection(
  trip: TripData,
  compact: boolean
): { center: [number, number]; scale: number } {
  if (trip.projection) {
    return { center: trip.projection.center as [number, number], scale: trip.projection.scale };
  }
  const coords = trip.days.filter(d => d.coords[0] !== 0 || d.coords[1] !== 0).map(d => d.coords);
  if (coords.length === 0) return { center: [114.1, 22.45], scale: compact ? 1800 : 1200 };
  if (coords.length === 1) return buildDayProjection(trip.days[0], compact, false);
  const lngs = coords.map(c => c[0]);
  const lats = coords.map(c => c[1]);
  const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  return { center: [midLng, midLat] as [number, number], scale: compact ? 1800 : 1200 };
}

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

export function TripMap({ trip, activeDayIndex = -1, onDayClick, className = '', compact = false }: TripMapProps) {
  const [mapData, setMapData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [islandGeoId, setIslandGeoId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [projState, setProjState] = useState<{ center: [number, number]; scale: number }>(() =>
    buildOverviewProjection(trip, compact)
  );
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 800, h: 500 });

  // ResizeObserver — 容器尺寸变化时更新 translate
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
            (g: any) => g.properties?.name === 'Iceland' || g.properties?.NAME === 'Iceland'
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

  // activeDayIndex 变化 → 动画过渡 projection
  useEffect(() => {
    const target =
      activeDayIndex >= 0 && activeDayIndex < trip.days.length
        ? buildDayProjection(trip.days[activeDayIndex], compact, trip.days.length > 1)
        : buildOverviewProjection(trip, compact);

    const startCenter = [...projState.center] as [number, number];
    const startScale = projState.scale;
    const dur = 600;
    const t0 = performance.now();
    let raf: number;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = ease(t);
      setProjState({
        center: [
          startCenter[0] + (target.center[0] - startCenter[0]) * e,
          startCenter[1] + (target.center[1] - startCenter[1]) * e,
        ],
        scale: startScale + (target.scale - startScale) * e,
      });
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDayIndex, compact, trip]);

  // 手动投影实例（用于计算地理名称的屏幕坐标）
  const d3Proj = useMemo(() => {
    return geoMercator()
      .center(projState.center)
      .scale(projState.scale)
      .translate([size.w / 2, size.h / 2]);
  }, [projState, size]);

  if (loading || !mapData) {
    return (
      <div className={`w-full h-full bg-transparent flex items-center justify-center ${className}`}>
        <div className="text-[#CEA472]/60 text-sm animate-pulse">地图加载中...</div>
      </div>
    );
  }

  const days = trip.days;
  const scaleLevel = projState.scale;

  // 计算标签（地理名称）— 预存 geographies 在 mapData 里
  const labelGeos: any[] = mapData?.objects?.countries?.geometries || [];
  const labelFont = Math.max(5, Math.min(compact ? 7 : 9, 12 - Math.round(scaleLevel / 300)));
  const labelStrokeW = compact ? 1.8 : 2.2;

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className}`}>
      <ComposableMap
        projection="geoMercator"
        projectionConfig={projState}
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
                const isIceland = islandGeoId ? geoKey === islandGeoId : (geo.properties?.name === 'Iceland');
                return (
                  <Geography
                    key={geoKey}
                    geography={geo}
                    style={{
                      default: {
                        fill: isIceland ? 'rgba(206, 164, 114, 0.22)' : 'rgba(255, 255, 255, 0.08)',
                        stroke: isIceland ? 'rgba(206, 164, 114, 0.4)' : 'rgba(255, 255, 255, 0.14)',
                        strokeWidth: isIceland ? 0.8 : 0.4,
                        outline: 'none',
                      },
                      hover: {
                        fill: isIceland ? 'rgba(206, 164, 114, 0.3)' : 'rgba(255, 255, 255, 0.12)',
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
          const segLength = 200;
          return (
            <Line
              key={`seg-${i}`}
              from={day.coords}
              to={next.coords}
              stroke={drawUpTo ? (isActiveSegment ? '#CEA472' : 'rgba(206, 164, 114, 0.6)') : 'rgba(206, 164, 114, 0.12)'}
              strokeWidth={isActiveSegment ? 2.5 : 1.4}
              strokeLinecap="round"
              style={{
                strokeDasharray: `${segLength}`,
                strokeDashoffset: drawUpTo ? 0 : segLength,
                transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.4s ease',
                filter: isActiveSegment ? 'drop-shadow(0 0 6px rgba(206, 164, 114, 0.7))' : 'none',
              }}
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
              style={{
                default: { cursor: 'pointer' },
                hover: { cursor: 'pointer' },
                pressed: { cursor: 'pointer' },
              }}
            >
              <g style={{
                animation: isSeen ? 'tripMarkerPop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both' : 'none',
                transformOrigin: 'center',
                transition: 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
              }}>
                {isActive && (
                  <>
                    <circle
                      r={compact ? 10 : 14}
                      fill="#CEA472"
                      opacity={0.15}
                      style={{
                        animation: 'tripMapPulse 2s ease-out infinite',
                        transformOrigin: 'center',
                      }}
                    />
                    <circle r={compact ? 6 : 9} fill="none" stroke="#CEA472" strokeWidth={1.5} opacity={0.5} />
                  </>
                )}
                <circle
                  r={compact ? (isActive ? 4 : 3) : (isActive ? 6 : 4.5)}
                  fill={isActive ? '#CEA472' : isSeen ? '#0a0a0f' : 'rgba(10,10,15,0.35)'}
                  stroke={isActive ? '#CEA472' : isSeen ? '#CEA472' : 'rgba(206,164,114,0.35)'}
                  strokeWidth={1.8}
                  style={{ transition: 'all 0.3s ease' }}
                />
                <text
                  textAnchor="middle"
                  y={compact ? -7 : -9}
                  fill={isActive ? '#CEA472' : isSeen ? '#CEA472' : 'rgba(206,164,114,0.4)'}
                  fontSize={compact ? (isActive ? 7 : 6) : (isActive ? 10 : 8)}
                  fontWeight={isActive ? 700 : 500}
                  fontFamily="inherit"
                  style={{ transition: 'all 0.3s ease', pointerEvents: 'none' }}
                >
                  {day.index}
                </text>
              </g>
            </Marker>
          );
        })}
      </ComposableMap>

      {/* 地理名称标签（用单独 d3 投影计算屏幕坐标） */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox={`0 0 ${size.w} ${size.h}`}
        preserveAspectRatio="none"
      >
        {labelGeos.map((geo: any) => {
          const center = getGeoCentroid(geo);
          if (!center) return null;
          const projected = d3Proj(center as [number, number]);
          if (!projected) return null;
          const [x, y] = projected;
          if (x < -50 || x > size.w + 50 || y < -50 || y > size.h + 50) return null;
          const name: string = geo.properties?.name || geo.properties?.NAME || '';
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
                fontWeight: 400,
                letterSpacing: 0.3,
                paintOrder: 'stroke',
                stroke: 'rgba(0, 0, 0, 0.7)',
                strokeWidth: labelStrokeW,
                strokeLinejoin: 'round',
                fill: 'rgba(255, 255, 255, 0.65)',
                transition: 'font-size 0.3s ease',
              }}
            >
              {name}
            </text>
          );
        })}
      </svg>

      <style jsx global>{`
        @keyframes tripMapPulse {
          0% { transform: scale(1); opacity: 0.4; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        @keyframes tripMarkerPop {
          0% { transform: scale(0); opacity: 0; }
          60% { transform: scale(1.25); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
