'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { MapPin, Calendar } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { sizedImageUrl } from '@/lib/image-url';
import { cachedFetch } from '@/lib/request-cache';
import type { TripVisit } from '@/lib/trip-visits';
import { isChinaRegionId, isWorldRegionId, regionDisplayName } from '@/lib/region-mapping';

// 照片类型定义（从 gallery_photos 获取）
interface PhotoVisit {
  id: number;
  title: string;
  region_id: number;
  date: string;
  year: number;
  image_url: string;
  url?: string;
  category: string;
  is_yearly?: boolean;
  region?: {
    id: number;
    name: string;
    type: string;
  };
}

interface VisitListProps {
  regionId: number | null;
  regionName: string;
  mapType?: 'china' | 'world';
  tripVisits?: TripVisit[];
}

// 列表项统一结构：相册照片 → /photos/<id>，旅行集 → /trips/<slug>
interface VisitItem {
  key: string;
  label: string;
  date: string;
  imageUrl: string;
  href: string;
}

function formatMonth(date: string): string {
  const [year, month] = date.split('-');
  return year && month ? `${year}年${month}月` : date;
}

export function VisitList({
  regionId,
  regionName,
  mapType = 'china',
  tripVisits = [],
}: VisitListProps) {
  const router = useRouter();
  const [visits, setVisits] = useState<PhotoVisit[]>([]);
  const [loading, setLoading] = useState(true);

  // 获取访问记录（从 gallery_photos 表）
  // 与地图高亮、其他列表共用同一次请求（cachedFetch 做并发去重 + 30s 缓存），
  // 避免首页两个列表各自再拉一遍完整相册数据
  const fetchVisits = useCallback(async () => {
    try {
      setLoading(true);
      const result = await cachedFetch<{ photos: PhotoVisit[] }>('/api/gallery/photos?compact=1');

      if (result.photos) {
        // 只取当前地图类型的照片，且排除年度相册
        let mapPhotos = (result.photos as PhotoVisit[]).filter(
          (photo: PhotoVisit) => photo.region?.type === mapType && !photo.is_yearly,
        );

        // 如果有 regionId，只显示该地区的记录
        if (regionId) {
          mapPhotos = mapPhotos.filter((photo: PhotoVisit) => photo.region_id === regionId);
        }

        // 按日期降序排列（最新的在前）
        mapPhotos.sort((a: PhotoVisit, b: PhotoVisit) => b.date.localeCompare(a.date));
        setVisits(mapPhotos);
      }
    } catch (error) {
      console.error('[VisitList] Failed to fetch visits:', error);
    } finally {
      setLoading(false);
    }
  }, [regionId, mapType]);

  useEffect(() => {
    fetchVisits();
  }, [fetchVisits]);

  // 相册记录 + 旅行集记录合并后按日期倒序
  const items = useMemo<VisitItem[]>(() => {
    const inThisMap = mapType === 'world' ? isWorldRegionId : isChinaRegionId;

    const tripItems: VisitItem[] = tripVisits
      .filter(trip => trip.regionIds.some(inThisMap))
      .filter(trip => !regionId || trip.regionIds.includes(regionId))
      .map(trip => ({
        key: trip.key,
        // 全部记录里与照片条目一致只显示地区名，进入某地区后再显示具体地点名
        label: regionId
          ? trip.title
          : trip.regionIds.filter(inThisMap).map(regionDisplayName).join('/'),
        date: trip.date,
        imageUrl: sizedImageUrl(trip.imageUrl, 400),
        href: trip.href,
      }));

    const photoItems: VisitItem[] = visits.map(visit => ({
      key: `photo-${visit.id}`,
      label: !regionId && visit.region?.name ? visit.region.name : visit.title,
      date: visit.date,
      imageUrl: sizedImageUrl(visit.image_url, 400),
      href: `/photos/${visit.id}`,
    }));

    return [...tripItems, ...photoItems].sort((a, b) => b.date.localeCompare(a.date));
  }, [visits, tripVisits, regionId, mapType]);

  const emptyText = regionId
    ? `该${mapType === 'world' ? '国家' : '地区'}暂无记录`
    : mapType === 'world'
      ? '暂无世界地图记录'
      : '暂无记录';

  return (
    <div className="bg-gradient-to-br from-[#CEA472]/5 to-black/40 p-4 flex flex-col h-[480px]">
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <h3
          key={regionName || 'all'}
          className="text-lg font-bold text-[#CEA472] visit-title-in"
        >
          {regionName ? regionName : '全部访问记录'}
        </h3>
        {loading ? (
          <span className="skeleton-shimmer block h-3 w-16 rounded-full" />
        ) : (
          <span key={items.length} className="text-xs text-[#CEA472]/60 visit-title-in">
            共 {items.length} 条记录
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex-1 space-y-3 pr-2" key="skeleton">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="skeleton-shimmer h-[84px] rounded-lg"
              style={{ animationDelay: `${i * 120}ms` }}
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex items-center justify-center flex-1">
          <div className="text-center">
            <MapPin className="w-12 h-12 text-[#CEA472]/50 mx-auto mb-3" />
            <p className="text-[#CEA472]/60">{emptyText}</p>
          </div>
        </div>
      ) : (
        <div key={regionId ?? 'all'} className="flex-1 overflow-y-auto space-y-3 pr-2">
          {items.map((item, index) => (
            <div
              key={item.key}
              onClick={() => router.push(item.href)}
              style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
              className="visit-card-in bg-black/40 hover:bg-black/60 transition-all duration-300 flex cursor-pointer"
            >
              {/* 左侧：文字信息 */}
              <div className="flex-1 p-3 flex flex-col justify-center">
                <div className="flex items-center gap-2 mb-2">
                  <MapPin className="w-4 h-4 text-[#CEA472]/70 flex-shrink-0" />
                  <span className="text-[#FFFFFF] text-sm font-medium truncate">
                    {item.label}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3 h-3 text-[#CEA472]/70 flex-shrink-0" />
                  <p className="text-[#FFFFFF]/70 text-xs">
                    {formatMonth(item.date)}
                  </p>
                </div>
              </div>

              {/* 右侧：图片 */}
              {item.imageUrl && (
                <div className="relative aspect-[3/2] h-[72px] flex-shrink-0">
                  <Image
                    src={item.imageUrl}
                    alt={item.label}
                    fill
                    className="object-cover"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
