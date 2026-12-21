'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Globe,
  Settings,
  ArrowUp,
} from 'lucide-react';
import { OptimizedImage } from '@/components/OptimizedImage';
import { RegionMap } from '@/components/visit-map';
import { Region } from '@/app/api/regions/route';
import { SplitTextTitle } from '@/components/split-text-title';
import { MapLoading } from '@/components/map-loading';
import { NotesSection } from '@/components/notes-section';
import Link from 'next/link';
import { Compass } from 'lucide-react';
import { cachedFetch } from '@/lib/request-cache';
import { isChinaRegionId, isWorldRegionId } from '@/lib/region-mapping';
import { useTripVisits } from '@/lib/trip-visits';
import { CONTENT_MAX_WIDTH_CLASS } from '@/lib/layout-widths';

// 格式化日期：将 '2025.01' 转换为 '2025年01月'
function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const [year, month] = dateStr.split('.');
  if (!year || !month) return dateStr;
  return `${year}年${month}月`;
}

// 动态导入地图组件（SSR: false）
const ChinaMap = dynamic(() => import('@/components/china-map').then(mod => ({ default: mod.ChinaMap })), {
  ssr: false,
  loading: () => <MapLoading label="加载中国地图中..." />
});

const WorldMap = dynamic(() => import('@/components/world-map').then(mod => ({ default: mod.WorldMap })), {
  ssr: false,
  loading: () => <MapLoading label="加载世界地图中..." />
});

// 动态导入打卡列表组件
const VisitList = dynamic(() => import('@/components/visit-list').then(mod => ({ default: mod.VisitList })), {
  ssr: false
});

// 世界地图打卡组件
function WorldTracker() {
  const [selectedRegion, setSelectedRegion] = useState<{ id: number; name: string } | null>(null);
  const [visitedFromPhotos, setVisitedFromPhotos] = useState<Set<number>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const { tripVisits } = useTripVisits();

  // 旅行集中属于世界地图的国家（如济州岛 → 韩国）
  const worldTripVisits = useMemo(
    () => tripVisits.filter(trip => trip.regionIds.some(isWorldRegionId)),
    [tripVisits]
  );

  // 地图高亮 = 相册记录 ∪ 旅行集国家，与右侧列表同源
  const visitedRegions = useMemo(() => {
    const merged = new Set(visitedFromPhotos);
    worldTripVisits.forEach(trip => {
      trip.regionIds.forEach(id => {
        if (isWorldRegionId(id)) merged.add(id);
      });
    });
    return merged;
  }, [visitedFromPhotos, worldTripVisits]);

  // 滚动到视口后才初始化（延迟 fetch + 地图渲染）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsReady(true);
          obs.disconnect();
        }
      },
      // 提前 600px 开始加载地图（chunk + GeoJSON），让数据在滚动到位前就绪
      { threshold: 0.05, rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 获取已访问的国家（从 gallery_photos 获取，type='world' 的记录）
  const fetchVisitedRegions = async () => {
    try {
      const result = await cachedFetch<{ photos: any[] }>('/api/gallery/photos?compact=1');
      if (result.photos) {
        // 只获取世界地图类型的 region_id
        const visitedIds = new Set<number>(
          result.photos
            .filter((photo: { region?: { type: string }; region_id: number }) => photo.region?.type === 'world')
            .map((photo: { region_id: number }) => photo.region_id)
        );
        setVisitedFromPhotos(visitedIds);
      }
    } catch (error) {
      console.error('[WorldTracker] Failed to fetch visited regions:', error);
    }
  };

  useEffect(() => {
    if (isReady) fetchVisitedRegions();
  }, [isReady]);

  const handleRegionClick = (regionId: number, regionName: string) => {
    // 如果点击已选中的地区，则取消选中（显示全部记录）
    if (selectedRegion?.id === regionId) {
      setSelectedRegion(null);
    } else {
      setSelectedRegion({ id: regionId, name: regionName });
    }
  };

  return (
    <div ref={containerRef} className="flex flex-col md:flex-row gap-6 items-start">
      {/* 左侧：世界地图 */}
      <div className="flex-1 w-full h-[480px]">
        {isReady ? (
          <WorldMap
            selectedRegion={selectedRegion}
            visitedRegions={visitedRegions}
            onRegionClick={handleRegionClick}
          />
        ) : (
          <MapLoading label="等待世界地图加载..." />
        )}
      </div>

      {/* 右侧：打卡记录列表 - 固定宽度，手机端最大高度限制 */}
      <div className="w-full md:w-[320px] flex-shrink-0">
        {isReady && (
          <VisitList
            mapType="world"
            regionId={selectedRegion?.id || null}
            regionName={selectedRegion?.name || ''}
            tripVisits={worldTripVisits}
          />
        )}
      </div>
    </div>
  );
}

// 旅行打卡追踪器组件（中国地图）
function VisitTracker() {
  const [selectedRegion, setSelectedRegion] = useState<{ id: number; name: string } | null>(null);
  const [visitedFromPhotos, setVisitedFromPhotos] = useState<Set<number>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const { tripVisits } = useTripVisits();

  // 旅行集中属于中国地图的省区（如党岭 → 四川、潮汕香港 → 广东/香港）
  const chinaTripVisits = useMemo(
    () => tripVisits.filter(trip => trip.regionIds.some(isChinaRegionId)),
    [tripVisits]
  );

  // 地图高亮 = 相册记录 ∪ 旅行集省区，与右侧列表同源
  const visitedRegions = useMemo(() => {
    const merged = new Set(visitedFromPhotos);
    chinaTripVisits.forEach(trip => {
      trip.regionIds.forEach(id => {
        if (isChinaRegionId(id)) merged.add(id);
      });
    });
    return merged;
  }, [visitedFromPhotos, chinaTripVisits]);

  // 滚动到视口后才初始化（延迟 fetch + 地图渲染）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsReady(true);
          obs.disconnect();
        }
      },
      // 提前 600px 开始加载地图（chunk + GeoJSON），让数据在滚动到位前就绪
      { threshold: 0.05, rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 获取已访问的地区（从 gallery_photos 获取）
  const fetchVisitedRegions = async () => {
    try {
      const result = await cachedFetch<{ photos: any[] }>('/api/gallery/photos?compact=1');
      if (result.photos) {
        const visitedIds = new Set<number>(
          result.photos.map((photo: { region_id: number }) => photo.region_id)
        );
        setVisitedFromPhotos(visitedIds);
      }
    } catch (error) {
      console.error('[VisitTracker] Failed to fetch visited regions:', error);
    }
  };

  useEffect(() => {
    if (isReady) fetchVisitedRegions();
  }, [isReady]);

  const handleRegionClick = (regionId: number, regionName: string) => {
    // 如果点击已选中的地区，则取消选中（显示全部记录）
    if (selectedRegion?.id === regionId) {
      setSelectedRegion(null);
    } else {
      setSelectedRegion({ id: regionId, name: regionName });
    }
  };

  return (
    <div ref={containerRef} className="flex flex-col md:flex-row gap-6 items-start">
      {/* 左侧：中国地图 */}
      <div className="flex-1 w-full h-[480px]">
        {isReady ? (
          <ChinaMap
            selectedRegion={selectedRegion}
            visitedRegions={visitedRegions}
            onRegionClick={handleRegionClick}
          />
        ) : (
          <MapLoading label="等待中国地图加载..." />
        )}
      </div>

      {/* 右侧：打卡记录列表 - 固定宽度，手机端最大高度限制 */}
      <div className="w-full md:w-[320px] flex-shrink-0">
        {isReady && (
          <VisitList
            mapType="china"
            regionId={selectedRegion?.id || null}
            regionName={selectedRegion?.name || ''}
            tripVisits={chinaTripVisits}
          />
        )}
      </div>
    </div>
  );
}

// ===== 滚动可见 hook =====
function useInView<T extends HTMLElement>(options?: IntersectionObserverInit) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  const [onceVisible, setOnceVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          setOnceVisible(true);
        } else {
          setInView(false);
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -60px 0px', ...options }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [options]);

  return { ref, inView, onceVisible };
}

export default function Home() {
  // 各 section 的可见性
  const hero          = useInView<HTMLElement>();
  const visits        = useInView<HTMLElement>();
  const visitsLegend  = useInView<HTMLDivElement>();
  const worldTracker  = useInView<HTMLDivElement>();
  const chinaTracker  = useInView<HTMLDivElement>();
  const footer        = useInView<HTMLElement>();
  const notesReveal   = useInView<HTMLElement>();

  return (
    <div className="min-h-screen bg-transparent text-white relative font-sans">
      {/* Hero 区域 */}
      <section ref={hero.ref} className="relative py-20 pt-32 px-4">
        <div className={`${CONTENT_MAX_WIDTH_CLASS} mx-auto`}>
          <div className="flex flex-col items-center text-center">
            {/* 头像 */}
            <div className={`relative mb-8 ${hero.onceVisible ? 'animate-hero-avatar' : 'opacity-0 scale-90 transition-all duration-500'}`}>
              {/* 发光效果 */}
              <div className="absolute inset-0 bg-[#CEA472] rounded-full blur-2xl opacity-30 scale-110 animate-pulse" />
              {/* 头像容器 */}
              <div className="relative w-48 h-48 md:w-64 md:h-64 rounded-full overflow-hidden border-4 border-[#CEA472]/50 shadow-2xl shadow-[#CEA472]/20">
                <Image
                  src="/assets/avatar@2x.webp"
                  alt="Tobi Lou"
                  fill
                  className="object-cover"
                  priority
                  sizes="(max-width: 768px) 192px, 256px"
                />
              </div>
              {/* 装饰环 */}
              <div className="absolute -inset-4 rounded-full border-2 border-[#CEA472]/20 animate-spin-slow" style={{ animationDuration: '20s' }} />
              <div className="absolute -inset-8 rounded-full border border-[#CEA472]/10" />
            </div>

            {/* 标题和介绍 */}
            <div className="relative z-10">
              <SplitTextTitle
                className="text-5xl md:text-7xl font-bold mb-6 leading-tight"
                lines={[
                  { text: '你好，我是', className: 'text-[#FFFFFF]' },
                  { text: 'Tobi Lou', className: 'text-[#CEA472]' },
                ]}
                subtitle="志之所趋，无远弗届"
                subtitleClassName="text-lg md:text-xl text-[#FFFFFF]/70 max-w-2xl mx-auto leading-relaxed"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 旅行集 */}
      <section
        ref={notesReveal.ref}
        className={`relative py-12 reveal ${notesReveal.onceVisible ? 'is-visible' : ''}`}
      >
        <NotesSection />
      </section>

      {/* 旅行打卡区域 */}
      <section
        id="visits"
        ref={visits.ref}
        className={`relative py-20 reveal ${visits.onceVisible ? 'is-visible' : ''}`}
      >
        <div className={`relative ${CONTENT_MAX_WIDTH_CLASS} mx-auto px-4 space-y-8`}>
          {/* 图例 - 两幅地图共用 */}
          <div ref={visitsLegend.ref} className={`flex items-center gap-6 text-sm reveal reveal-delayed-1 ${visitsLegend.onceVisible ? 'is-visible' : ''}`}>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-[#002D28] rounded"></div>
              <span className="text-[#FFFFFF]/70">久居</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-[#CEA472] rounded"></div>
              <span className="text-[#FFFFFF]/70">曾至</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-black/30 border-2 border-[#CEA472]/40 rounded"></div>
              <span className="text-[#FFFFFF]/70">未临</span>
            </div>
          </div>

          {/* 世界地图 */}
          <div ref={worldTracker.ref} className={`reveal reveal-delayed-2 ${worldTracker.onceVisible ? 'is-visible' : ''}`}>
            <WorldTracker />
          </div>

          {/* 中国地图 */}
          <div ref={chinaTracker.ref} className={`reveal reveal-delayed-3 ${chinaTracker.onceVisible ? 'is-visible' : ''}`}>
            <VisitTracker />
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer
        ref={footer.ref}
        className={`relative py-12 px-4 reveal reveal-delayed-2 ${footer.onceVisible ? 'is-visible' : ''}`}
      >
        <div className={`${CONTENT_MAX_WIDTH_CLASS} mx-auto text-center`}>
          <div className="flex items-center justify-center gap-3 mb-4">
            <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-[#CEA472]/50 shadow-lg shadow-[#CEA472]/30">
              <Image
                src="/assets/avatar@2x.webp"
                alt="Tobi Lou"
                fill
                className="object-cover"
                priority={false}
                sizes="40px"
              />
            </div>
            <span className="text-xl font-bold text-[#CEA472]">Tobi Lou</span>
          </div>
          <p className="text-[#FFFFFF]/60 mb-6">志之所趋，无远弗届</p>
          <div className="text-sm text-[#FFFFFF]/40">
            <p>© {new Date().getFullYear()} Tobi Lou. All rights reserved.</p>
            <p className="mt-2">
              <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" className="hover:text-[#CEA472] transition-colors">
                沪ICP备2026010449号-1
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
