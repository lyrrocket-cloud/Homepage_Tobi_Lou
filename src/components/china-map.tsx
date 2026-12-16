'use client';

import React, { useEffect, useState } from 'react';
import { ComposableMap, Geographies, Geography } from 'react-simple-maps';
import { CountUp } from '@/components/count-up';
import { MapLoading } from '@/components/map-loading';
// 省份/国家 ID 映射与打卡列表共用同一份数据
import { provinceCodeToId, provinceNameToId } from '@/lib/region-mapping';

interface ChinaMapProps {
  onRegionClick: (regionId: number, regionName: string) => void;
  selectedRegion?: { id: number; name: string } | null;
  visitedRegions?: Set<number>;
  className?: string;
}

// 地图数据源（本地化）
// ?v= 用于配合长效缓存：数据更新时提升版本号即可让浏览器重新下载
const CHINA_MAP_URL = '/data/china.geo.json?v=2';

export function ChinaMap({ onRegionClick, selectedRegion, visitedRegions = new Set(), className = '' }: ChinaMapProps) {
  const [mapData, setMapData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState({
    show: false,
    content: '',
  });

  useEffect(() => {
    const fetchMapData = async () => {
      try {
        const response = await fetch(CHINA_MAP_URL);
        if (!response.ok) throw new Error('Failed to fetch map data');
        const data = await response.json();
        setMapData(data);
        setLoading(false);
      } catch (err) {
        console.error('中国地图加载失败:', err);
        setError('无法加载地图数据');
        setLoading(false);
      }
    };

    fetchMapData();
  }, []);

  const getProvinceCode = (geo: any): string => {
    return geo.properties.adcode?.toString() ||
           geo.properties.id?.toString() ||
           geo.properties.code?.toString() || '';
  };

  const getProvinceName = (geo: any): string => {
    return geo.properties.name ||
           geo.properties.NAME ||
           geo.properties.province ||
           geo.properties.nm || '';
  };

  const getRegionId = (geo: any): number => {
    // 首先尝试使用省份名称映射
    const name = getProvinceName(geo);
    const mappedById = provinceNameToId[name];
    if (mappedById) {
      return mappedById;
    }
    
    // 如果名称映射失败，尝试使用 adcode（备用数据源格式）
    const code = geo.properties.adcode?.toString() ||
                 geo.properties.id?.toString() ||
                 geo.properties.code?.toString() || '';
    
    if (code && provinceCodeToId[code]) {
      return provinceCodeToId[code];
    }
    
    // 如果都没有映射，返回 0
    console.log('[ChinaMap] No mapping for name:', name, 'code:', code);
    return 0;
  };

  const handleMouseEnter = (geo: any, event: React.MouseEvent) => {
    const name = getProvinceName(geo);
    const regionId = getRegionId(geo);
    const isSelected = selectedRegion?.id === regionId;
    const isVisited = visitedRegions.has(regionId);
    
    setTooltip({
      show: true,
      content: `${name}${isVisited ? ' ✓' : ''}`,
    });
  };

  const handleMouseLeave = () => {
    setTooltip({ show: false, content: '' });
  };

  if (loading) {
    return <MapLoading label="加载中国地图中..." className={className} />;
  }

  if (error || !mapData) {
    return (
      <div className={`w-full h-[480px] bg-transparent flex items-center justify-center ${className}`}>
        <div className="text-center">
          <p className="text-white/60 mb-4">{error || '地图数据加载失败'}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f] rounded-lg font-semibold"
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-[480px] overflow-hidden select-none ${className}`}>
      <ComposableMap
        projection="geoMercator"
        projectionConfig={{
          center: [104, 37.5],
          scale: 600,
        }}
        className="w-full h-full"
      >
        <Geographies geography={mapData}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const regionId = getRegionId(geo);
                const isChecked = visitedRegions.has(regionId);
                const isSelected = selectedRegion?.id === regionId;
                // 上海(108)和江苏(109)使用特殊颜色（久居）
                const isHome = regionId === 108 || regionId === 109;

                // 根据状态确定填充颜色
                const getFillColor = () => {
                  if (isHome) return '#002D28'; // 深绿色表示"久居"
                  if (isChecked) return '#CEA472'; // 金色表示"曾至"
                  return 'rgba(255, 255, 255, 0.1)';
                };

                const getFillOpacity = () => {
                  if (isHome) return 0.5;
                  if (isChecked) return 0.5;
                  return 0.4;
                };

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    className={isChecked ? 'visited-glow' : undefined}
                    onClick={() => onRegionClick(regionId, getProvinceName(geo))}
                    onMouseEnter={(e) => handleMouseEnter(geo, e)}
                    onMouseLeave={handleMouseLeave}
                    style={{
                      default: {
                        fill: getFillColor(),
                        fillOpacity: getFillOpacity(),
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: 0.5,
                        outline: 'none',
                        transition: 'all 0.3s ease',
                        cursor: 'pointer',
                        filter: isChecked ? 'drop-shadow(0 0 3px rgba(206, 164, 114, 0.7))' : 'none',
                      },
                      hover: {
                        fill: isHome ? '#003d36' : '#CEA472',
                        fillOpacity: 1,
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: 1,
                        outline: 'none',
                        cursor: 'pointer',
                        filter: isChecked ? 'drop-shadow(0 0 9px rgba(206, 164, 114, 1))' : 'drop-shadow(0 0 4px rgba(206, 164, 114, 0.5))',
                      },
                      pressed: {
                        fill: isHome ? '#001f1c' : '#CEA472',
                        fillOpacity: 1,
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: 1.5,
                        outline: 'none',
                        cursor: 'pointer',
                      },
                    }}
                  />
                );
              })
            }
          </Geographies>
      </ComposableMap>

      {/* 左上角统计信息 */}
      <div className="absolute top-3 left-3 text-white text-sm font-medium z-50 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
        <CountUp
          value={(() => {
            // 计算已访问的中国省份数量
            const chinaProvinceIds = new Set(Object.values(provinceNameToId));
            let count = 0;
            visitedRegions.forEach(id => {
              if (chinaProvinceIds.has(id)) count++;
            });
            return count;
          })()}
          className="text-[#CEA472]"
        />
        <span className="text-white/60"> / </span>
        <span className="text-white/80">{mapData?.features?.length || 34}</span>
        <span className="text-white/60 ml-1">省区</span>
      </div>

      {/* Tooltip - 固定在容器右上角 */}
      {tooltip.show && (
        <div
          className="absolute top-3 right-3 pointer-events-none text-white text-sm font-medium z-50 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
        >
          {tooltip.content}
        </div>
      )}
    </div>
  );
}
