'use client';

import { useEffect, useState, useRef } from 'react';
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
  Line,
} from 'react-simple-maps';
import type { TripData } from '@/lib/trips';

interface TripMapProps {
  trip: TripData;
  activeDayIndex?: number;
  onDayClick?: (index: number) => void;
  className?: string;
  compact?: boolean;
}

// 世界地图数据路径（项目已有）
const WORLD_MAP_URL = '/data/world-110m.json';

export function TripMap({ trip, activeDayIndex = -1, onDayClick, className = '', compact = false }: TripMapProps) {
  const [mapData, setMapData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [islandGeoId, setIslandGeoId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchMap = async () => {
      try {
        const r = await fetch(WORLD_MAP_URL);
        if (!r.ok) throw new Error('地图数据加载失败');
        const data = await r.json();
        setMapData(data);

        // 找冰岛的 geo id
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

  // 投影配置：中心在 trip 的 route 中点
  const getProjectionConfig = (): { center: [number, number]; scale: number } => {
    if (trip.projection) {
      return {
        center: [trip.projection.center[0], trip.projection.center[1]],
        scale: trip.projection.scale,
      };
    }
    // 自动计算：取所有 day 坐标的中点
    const coords = trip.days.map(d => d.coords);
    const lngs = coords.map(c => c[0]);
    const lats = coords.map(c => c[1]);
    const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    return { center: [midLng, midLat] as [number, number], scale: 1100 };
  };

  if (loading || !mapData) {
    return (
      <div className={`w-full h-full bg-transparent flex items-center justify-center ${className}`}>
        <div className="text-[#CEA472]/60 text-sm animate-pulse">地图加载中...</div>
      </div>
    );
  }

  const projConfig = getProjectionConfig();
  const days = trip.days;

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden select-none ${className}`}>
      <ComposableMap
        projection="geoMercator"
        projectionConfig={projConfig}
        className="w-full h-full"
        style={{ background: 'transparent' }}
      >
        {/* 底图 */}
        <Geographies geography={mapData}>
          {({ geographies }) =>
            geographies.map((geo) => {
              const geoKey = geo.rsmKey || String(geo.id);
              const isIceland = islandGeoId ? geoKey === islandGeoId : (geo.properties?.name === 'Iceland');
              return (
                <Geography
                  key={geoKey}
                  geography={geo}
                  style={{
                    default: {
                      fill: isIceland ? 'rgba(206, 164, 114, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                      stroke: isIceland ? 'rgba(206, 164, 114, 0.3)' : 'rgba(255, 255, 255, 0.06)',
                      strokeWidth: isIceland ? 0.8 : 0.3,
                      outline: 'none',
                    },
                    hover: {
                      fill: isIceland ? 'rgba(206, 164, 114, 0.25)' : 'rgba(255, 255, 255, 0.06)',
                      outline: 'none',
                    },
                    pressed: { outline: 'none' },
                  }}
                />
              );
            })
          }
        </Geographies>

        {/* Day 之间的轨迹线（折线）— scroll-driven 逐步绘制 */}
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

        {/* Day 内部的徒步轨迹（可选，细虚线） */}
        {days.map((day) =>
          day.trail && day.trail.length >= 2
            ? day.trail.slice(0, -1).map((pt, j) => {
                const nextPt = day.trail![j + 1];
                const isActive = activeDayIndex === day.index - 1;
                return (
                  <Line
                    key={`trail-${day.index}-${j}`}
                    from={pt}
                    to={nextPt}
                    stroke={isActive ? 'rgba(206, 164, 114, 0.6)' : 'rgba(206, 164, 114, 0.2)'}
                    strokeWidth={isActive ? 1.2 : 0.7}
                    strokeDasharray="3,3"
                    style={{ transition: 'all 0.4s ease' }}
                  />
                );
              })
            : null
        )}

        {/* Day 标记点 — 带入场弹出 + active 脉冲 */}
        {days.map((day, i) => {
          const isActive = activeDayIndex === i;
          const isSeen = activeDayIndex >= i; // 滚动经过后保持 "已访问" 视觉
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
              {/* 弹出入场 */}
              <g style={{
                animation: isSeen ? 'tripMarkerPop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both' : 'none',
                transformOrigin: 'center',
              }}>
                {/* 外圈脉冲（active 时） */}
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
                {/* 主点 — 已访问/激活/未访问 三态 */}
                <circle
                  r={compact ? (isActive ? 4 : 3) : (isActive ? 6 : 4.5)}
                  fill={isActive ? '#CEA472' : isSeen ? '#0a0a0f' : 'rgba(10,10,15,0.35)'}
                  stroke={isActive ? '#CEA472' : isSeen ? '#CEA472' : 'rgba(206,164,114,0.35)'}
                  strokeWidth={1.8}
                  style={{ transition: 'all 0.3s ease' }}
                />
                {/* Day 编号 */}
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

      {/* 动画 keyframes */}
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
