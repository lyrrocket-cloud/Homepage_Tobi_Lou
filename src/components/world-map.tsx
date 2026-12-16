'use client';

import { useState, useEffect } from 'react';
import { ComposableMap, Geographies, Geography } from 'react-simple-maps';
import { feature } from 'topojson-client';
import { CountUp } from '@/components/count-up';
import { MapLoading } from '@/components/map-loading';
// 省份/国家 ID 映射与打卡列表共用同一份数据
import { englishToChinese, countryNameToId } from '@/lib/region-mapping';

// 本地地图数据路径
// ?v= 用于配合长效缓存：数据更新时提升版本号即可让浏览器重新下载
const WORLD_MAP_URL = '/data/world-110m.json?v=2';

interface WorldMapProps {
  onRegionClick: (regionId: number, regionName: string) => void;
  selectedRegion?: { id: number; name: string } | null;
  visitedRegions?: Set<number>;
  className?: string;
}

export function WorldMap({ onRegionClick, selectedRegion, visitedRegions = new Set(), className = '' }: WorldMapProps) {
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
        const response = await fetch(WORLD_MAP_URL);
        if (!response.ok) throw new Error('Failed to fetch map data');
        const topology = await response.json();
        // 将 TopoJSON 转换为 GeoJSON
        const geoData = feature(topology, topology.objects.countries);
        setMapData(geoData);
        setLoading(false);
      } catch (err) {
        console.error('地图加载失败:', err);
        setError('无法加载地图数据');
        setLoading(false);
      }
    };

    fetchMapData();
  }, []);

  const getCountryName = (geo: any): string => {
    // TopoJSON world-atlas 格式
    return geo.properties?.name ||
           geo.properties?.ADMIN ||
           geo.properties?.NAME ||
           geo.properties?.country ||
           '';
  };

  const getCountryChineseName = (englishName: string): string => {
    return englishToChinese[englishName] || englishName;
  };

  const getRegionId = (geo: any): number => {
    const name = getCountryName(geo);
    return countryNameToId[name] || 0;
  };

  const handleMouseEnter = (geo: any, event: React.MouseEvent) => {
    const englishName = getCountryName(geo);
    const regionId = getRegionId(geo);
    const isVisited = visitedRegions.has(regionId);
    const chineseName = getCountryChineseName(englishName);

    if (englishName) {
      setTooltip({
        show: true,
        content: `${chineseName}${isVisited ? ' ✓' : ''}`,
      });
    }
  };

  const handleMouseLeave = () => {
    setTooltip({ show: false, content: '' });
  };

  const handleClick = (geo: any) => {
    const englishName = getCountryName(geo);
    const regionId = getRegionId(geo);
    const chineseName = getCountryChineseName(englishName);
    if (regionId > 0 && chineseName) {
      onRegionClick(regionId, chineseName);
    }
  };

  if (loading) {
    return <MapLoading label="加载世界地图中..." className={className} />;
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
        projection="geoNaturalEarth1"
        projectionConfig={{
          scale: 200,
          center: [20, 5],
        }}
        className="w-full h-full"
      >
        <Geographies geography={mapData}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const regionId = getRegionId(geo);
                const englishName = getCountryName(geo);
                const isVisited = visitedRegions.has(regionId);
                const isSelected = selectedRegion?.id === regionId;
                // 中国和台湾使用特殊颜色（久居）
                const isHome = regionId === 100 || englishName === 'Taiwan';

                // 根据状态确定填充颜色
                const getFillColor = () => {
                  if (isHome) return '#002D28'; // 深绿色表示"久居"
                  if (isVisited) return '#CEA472'; // 金色表示"曾至"
                  if (isSelected) return '#CEA472';
                  return 'rgba(255, 255, 255, 0.1)';
                };

                const getFillOpacity = () => {
                  if (isHome) return 0.5;
                  if (isVisited) return 0.5;
                  if (isSelected) return 0.8;
                  return 0.3;
                };

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    className={isVisited ? 'visited-glow' : undefined}
                    onClick={() => handleClick(geo)}
                    onMouseEnter={(e) => handleMouseEnter(geo, e)}
                    onMouseLeave={handleMouseLeave}
                    style={{
                      default: {
                        fill: getFillColor(),
                        fillOpacity: getFillOpacity(),
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: regionId > 0 ? 0.3 : 0.1,
                        outline: 'none',
                        transition: 'all 0.3s ease',
                        cursor: regionId > 0 ? 'pointer' : 'default',
                        filter: isVisited ? 'drop-shadow(0 0 3px rgba(206, 164, 114, 0.7))' : 'none',
                      },
                      hover: {
                        fill: isHome ? '#003d36' : '#CEA472',
                        fillOpacity: 1,
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: regionId > 0 ? 0.8 : 0.3,
                        outline: 'none',
                        cursor: regionId > 0 ? 'pointer' : 'default',
                        filter: isVisited ? 'drop-shadow(0 0 9px rgba(206, 164, 114, 1))' : 'drop-shadow(0 0 4px rgba(206, 164, 114, 0.5))',
                      },
                      pressed: {
                        fill: isHome ? '#001f1c' : '#CEA472',
                        fillOpacity: 1,
                        stroke: isHome ? '#004d44' : '#CEA472',
                        strokeWidth: 1,
                        outline: 'none',
                        cursor: regionId > 0 ? 'pointer' : 'default',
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
        <CountUp value={visitedRegions.size} className="text-[#CEA472]" />
        <span className="text-white/60"> / </span>
        <span className="text-white/80">{mapData?.features?.length || 0}</span>
        <span className="text-white/60 ml-1">国家</span>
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
