'use client';

import { useState, useEffect, useCallback, useRef, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { TripData } from '@/lib/trips';

interface TripPageClientProps {
  trip: TripData;
}

// 把 storage key 转成 image proxy URL
function imageUrl(key: string): string {
  if (!key) return '';
  if (key.startsWith('/api/image/')) return key;
  return `/api/image/${encodeURIComponent(key)}`;
}

// 给每个 Day 的 photos 加 image proxy 前缀
function withImageUrls(trip: TripData): TripData {
  return {
    ...trip,
    cover: trip.cover ? imageUrl(trip.cover) : trip.cover,
    days: trip.days.map(d => ({
      ...d,
      photos: d.photos?.map(imageUrl),
    })),
  };
}

/**
 * 计算某张图相对当前索引的位置：0 = 居中，+1 = 右侧一张，-1 = 左侧一张…
 * 采用居中取模，首尾可以无缝循环。
 */
function getSlideOffset(index: number, current: number, total: number) {
  if (total === 0) return 0;
  const half = Math.floor(total / 2);
  let offset = (index - current + half) % total;
  if (offset < 0) offset += total;
  return offset - half;
}

const OVERVIEW_INTERVAL = 4200;
const DAY_PHOTO_INTERVAL = 3200;

export function TripPageClient({ trip }: TripPageClientProps) {
  const fullTrip = withImageUrls(trip);
  const total = fullTrip.days.length;

  // 总览当前高亮/轮播到的 Day
  const [activeDay, setActiveDay] = useState(0);
  // 当前打开的日期视图（null = 总览）
  const [viewDay, setViewDay] = useState<number | null>(null);
  // 日期视图里保留当前（或最后一次）展示的 Day，保证退场动画期间内容不消失
  const [shownDay, setShownDay] = useState<number | null>(null);
  // 鼠标悬停在轮播区域时暂停自动轮播
  const [overviewPaused, setOverviewPaused] = useState(false);

  // 页面锁定为单屏：禁用纵向滚动
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // 总览自动轮播：仅在总览且未悬停时运行
  useEffect(() => {
    if (overviewPaused || viewDay !== null || total <= 1) return;
    const timer = window.setInterval(() => {
      setActiveDay(prev => (prev + 1) % total);
    }, OVERVIEW_INTERVAL);
    return () => window.clearInterval(timer);
  }, [overviewPaused, viewDay, total]);

  const openDay = useCallback((index: number) => {
    setShownDay(index);
    setViewDay(index);
  }, []);

  const closeDay = useCallback(() => setViewDay(null), []);

  return (
    <div className="fixed inset-0 z-10 h-[100dvh] w-full overflow-hidden text-white">
      {/* 总览全屏背景 */}
      <OverviewBackground trip={fullTrip} activeDay={activeDay} hidden={viewDay !== null} />

      {/* 总览层 */}
      <div
        className={`absolute inset-0 transition-all duration-700 ease-out ${
          viewDay === null ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-6 pointer-events-none'
        }`}
      >
        <OverviewContent
          trip={fullTrip}
          activeDay={activeDay}
          onHoverChange={setOverviewPaused}
          onSelectDay={openDay}
        />
      </div>

      {/* 日期详情层 */}
      <div
        className={`absolute inset-0 transition-all duration-700 ease-out ${
          viewDay !== null ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10 pointer-events-none'
        }`}
      >
        {shownDay !== null && (
          <TripDayView
            key={shownDay}
            trip={fullTrip}
            dayIndex={shownDay}
            active={viewDay !== null}
            onBack={closeDay}
          />
        )}
      </div>
    </div>
  );
}

// ===================== 总览背景 =====================
function OverviewBackground({
  trip,
  activeDay,
  hidden,
}: {
  trip: TripData;
  activeDay: number;
  hidden: boolean;
}) {
  const fallback = trip.cover ? imageUrl(trip.cover) : '';

  return (
    <div
      className={`absolute inset-0 transition-opacity duration-700 ease-out ${
        hidden ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {trip.days.map((day, i) => {
        const src = (day.photos && day.photos[0]) || fallback;
        if (!src) return null;
        return (
          <img
            key={day.index}
            src={src}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-out ${
              i === activeDay ? 'opacity-100' : 'opacity-0'
            }`}
          />
        );
      })}
      {/* 蒙版：顶部压暗让导航清晰，底部压暗让文字可读 */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/75" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/20" />
    </div>
  );
}

// ===================== 总览内容 =====================
function OverviewContent({
  trip,
  activeDay,
  onHoverChange,
  onSelectDay,
}: {
  trip: TripData;
  activeDay: number;
  onHoverChange: (paused: boolean) => void;
  onSelectDay: (index: number) => void;
}) {
  return (
    <>
      {/* 顶部返回 */}
      <div className="absolute top-16 left-0 right-0 z-20">
        <div className="mx-auto flex max-w-7xl items-center px-5 md:px-6">
          <Link
            href="/notes"
            aria-label="返回游记集"
            title="返回游记集"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#CEA472]/30 bg-black/30 text-white/80 backdrop-blur-sm transition-colors hover:border-[#CEA472]/50 hover:bg-[#CEA472]/15 hover:text-[#CEA472]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </div>
      </div>

      {/* 底部：左侧标题 + 右侧 Day 槽位 */}
      <div className="absolute inset-x-0 bottom-0 z-10">
        <div className="mx-auto max-w-7xl px-5 pb-10 md:px-6 md:pb-14">
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            {/* 左下角文字 */}
            <div className="md:w-[34%] md:flex-shrink-0">
              <h1
                className="mb-4 whitespace-nowrap text-4xl font-black leading-[0.95] tracking-tight text-white md:text-5xl lg:text-6xl xl:text-7xl"
                style={{ fontFamily: "'Playfair Display', 'Times New Roman', serif" }}
              >
                {trip.title}
              </h1>
              <div className="text-sm tracking-wide text-[#CEA472]/90 md:text-base">
                {trip.days[0]?.date?.replace(/-/g, '.')}
                {' — '}
                {trip.days[trip.days.length - 1]?.date?.replace(/-/g, '.')}
              </div>
            </div>

            {/* 右侧：按旅行天数生成的槽位 */}
            <div
              className="w-full md:w-[62%] md:flex-shrink-0"
              onMouseEnter={() => onHoverChange(true)}
              onMouseLeave={() => onHoverChange(false)}
            >
              <DaySlots trip={trip} activeDay={activeDay} onSelect={onSelectDay} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ===================== Day 槽位（不横向滚动，按天数分行槽） =====================
function DaySlots({
  trip,
  activeDay,
  onSelect,
}: {
  trip: TripData;
  activeDay: number;
  onSelect: (index: number) => void;
}) {
  const total = trip.days.length;
  const fallback = trip.cover ? imageUrl(trip.cover) : '';

  return (
    <div
      className="grid w-full items-end gap-1.5 md:gap-3"
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
    >
      {trip.days.map((day, i) => {
        const isActive = i === activeDay;
        const cover = (day.photos && day.photos[0]) || fallback;
        return (
          <button
            key={day.index}
            type="button"
            onClick={() => onSelect(i)}
            aria-label={`查看 Day ${day.index}`}
            className={`group relative origin-bottom overflow-hidden rounded-lg border transition-all duration-500 ease-out ${
              isActive
                ? 'z-20 scale-110 border-[#CEA472]/70 opacity-100 shadow-[0_18px_45px_-12px_rgba(206,164,114,0.55)]'
                : 'z-10 scale-90 border-white/10 opacity-60 hover:scale-95 hover:opacity-90'
            }`}
          >
            <div className="relative w-full" style={{ aspectRatio: '2 / 3' }}>
              {cover && (
                <img
                  src={cover}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  loading="lazy"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-1.5 text-left md:p-2.5">
                <div className="text-[8px] uppercase tracking-wider text-[#CEA472] md:text-[10px]">
                  Day {String(day.index).padStart(2, '0')}
                </div>
                <div className="text-[8px] text-white/80 md:text-[10px]">
                  {day.date.slice(5, 10).replace('-', '.')}
                </div>
              </div>
              {isActive && (
                <div className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#CEA472] shadow-[0_0_8px_rgba(206,164,114,0.9)]" />
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ===================== 日期详情：底部照片轮播 =====================
function TripDayView({
  trip,
  dayIndex,
  active,
  onBack,
}: {
  trip: TripData;
  dayIndex: number;
  active: boolean;
  onBack: () => void;
}) {
  const day = trip.days[dayIndex];
  const photos = day.photos ?? [];
  const [photoIdx, setPhotoIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  // 当天照片自动轮播
  useEffect(() => {
    if (!active || paused || photos.length <= 1) return;
    const timer = window.setInterval(() => {
      setPhotoIdx(prev => (prev + 1) % photos.length);
    }, DAY_PHOTO_INTERVAL);
    return () => window.clearInterval(timer);
  }, [active, paused, photos.length]);

  // 背景跟随当前轮播照片切换：保留上一张做交叉淡入，避免闪黑
  const fallback = trip.cover ? imageUrl(trip.cover) : '';
  const currentPhoto = photos[photoIdx] || fallback;
  const lastPhotoRef = useRef(currentPhoto);
  const [prevPhoto, setPrevPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (currentPhoto && currentPhoto !== lastPhotoRef.current) {
      setPrevPhoto(lastPhotoRef.current || null);
      lastPhotoRef.current = currentPhoto;
    }
  }, [currentPhoto]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* 背景：当前轮播照片铺满整屏（与主界面蒙版保持一致） */}
      {prevPhoto && (
        <img
          src={prevPhoto}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {currentPhoto && (
        <img
          key={currentPhoto}
          src={currentPhoto}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ animation: 'day-bg-fade 1s ease-out both' }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/75" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/20" />

      {/* 顶部：返回 + 当日信息（不再保留左下角文字） */}
      <div className="absolute inset-x-0 top-16 z-30 md:top-20">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 md:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            返回行程
          </button>
          <div className="text-right">
            <div className="text-xs tracking-wider text-[#CEA472] md:text-sm">
              Day {String(day.index).padStart(2, '0')} / {trip.days.length}
            </div>
            <div className="mt-0.5 text-[10px] text-white/60 md:text-xs">
              {day.date.replace(/-/g, '.')}
            </div>
          </div>
        </div>
      </div>

      {/* 整个底部：当日照片轮播 */}
      <div
        className="absolute inset-x-0 bottom-0 z-20 h-[68%] md:h-[64%]"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div
          className="relative h-full w-full"
          style={
            {
              '--card-w': 'clamp(110px, 17vw, 220px)',
              '--slot-gap': 'calc(var(--card-w) * 0.66)',
            } as CSSProperties
          }
        >
          {photos.map((src, i) => {
            const offset = getSlideOffset(i, photoIdx, photos.length);
            const distance = Math.abs(offset);
            if (distance > 4) return null;
            const isActive = offset === 0;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setPhotoIdx(i)}
                aria-label={`查看第 ${i + 1} 张照片`}
                className={`absolute bottom-12 left-1/2 origin-bottom overflow-hidden rounded-lg border transition-all duration-500 ease-out md:bottom-14 ${
                  isActive
                    ? 'border-[#CEA472]/70 shadow-[0_18px_45px_-12px_rgba(206,164,114,0.55)]'
                    : 'border-white/10'
                }`}
                style={{
                  width: 'var(--card-w)',
                  aspectRatio: '2 / 3',
                  transform: `translateX(calc(-50% + ${offset} * var(--slot-gap))) scale(${
                    isActive ? 1.1 : 0.9
                  })`,
                  opacity: distance <= 3 ? (isActive ? 1 : 0.6) : 0,
                  zIndex: 50 - distance,
                  pointerEvents: distance <= 3 ? 'auto' : 'none',
                  willChange: 'transform, opacity',
                }}
              >
                <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
                <div
                  className={`absolute inset-0 bg-black/40 transition-opacity duration-500 ${
                    isActive ? 'opacity-0' : 'opacity-100'
                  }`}
                />
                <div className="absolute inset-x-0 bottom-0 p-1.5 text-left md:p-2.5">
                  <div className="text-[8px] uppercase tracking-wider text-[#CEA472] md:text-[10px]">
                    {String(i + 1).padStart(2, '0')}
                    <span className="ml-1 text-white/40">/ {String(photos.length).padStart(2, '0')}</span>
                  </div>
                </div>
                {isActive && (
                  <div className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#CEA472] shadow-[0_0_8px_rgba(206,164,114,0.9)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* 照片计数 */}
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-[10px] tracking-widest text-white/40">
          <span className="text-[#CEA472]/80">{String(photoIdx + 1).padStart(2, '0')}</span>
          <span>/</span>
          <span>{String(photos.length).padStart(2, '0')}</span>
        </div>
      </div>
    </div>
  );
}
