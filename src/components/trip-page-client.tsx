'use client';

import { useState, useEffect, useCallback, useRef, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { TripData } from '@/lib/trips';

interface TripPageClientProps {
  trip: TripData;
}

// 两个视图共用同一套轮播行为
const CAROUSEL_INTERVAL = 3600;
const MAX_VISIBLE_SLOTS = 5;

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

export function TripPageClient({ trip }: TripPageClientProps) {
  const fullTrip = withImageUrls(trip);

  // 总览当前高亮/轮播到的 Day
  const [activeDay, setActiveDay] = useState(0);
  // 当前打开的日期视图（null = 总览）
  const [viewDay, setViewDay] = useState<number | null>(null);
  // 日期视图里保留当前（或最后一次）展示的 Day，保证退场动画期间内容不消失
  const [shownDay, setShownDay] = useState<number | null>(null);

  // 页面锁定为单屏：禁用纵向滚动
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const openDay = useCallback((index: number) => {
    setShownDay(index);
    setViewDay(index);
  }, []);

  const closeDay = useCallback(() => setViewDay(null), []);

  return (
    <div className="fixed inset-0 z-10 h-[100dvh] w-full overflow-hidden text-white">
      {/* 总览全屏背景（跟随当前 Day 切换） */}
      <OverviewBackground trip={fullTrip} activeDay={activeDay} hidden={viewDay !== null} />

      {/* 总览层 */}
      <div
        className={`absolute inset-0 transition-all duration-700 ease-out ${
          viewDay === null ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-6 pointer-events-none'
        }`}
      >
        <OverviewContent
          trip={fullTrip}
          onActiveDayChange={setActiveDay}
          onOpenDay={openDay}
          enabled={viewDay === null}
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

// ===================== 共用轮播组件 =====================
interface CarouselItem {
  image: string;
  ariaLabel: string;
  dotLabel: string;
  label: ReactNode;
}

function TripCarousel({
  items,
  onActiveChange,
  onActivate,
  enabled = true,
}: {
  items: CarouselItem[];
  onActiveChange?: (index: number) => void;
  onActivate?: (index: number) => void;
  enabled?: boolean;
}) {
  const total = items.length;
  // positionIndex：决定卡片在轨道中的位置，仅由自动播放 / 圆点 / PREV/NEXT 改变
  const [positionIndex, setPositionIndex] = useState(0);
  // hovered：仅切换高亮 / 背景 / 圆点，不改变卡片位置
  const [hovered, setHovered] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [transitions, setTransitions] = useState(true);
  // 可见槽位：桌面 5 张，移动端 3 张
  const [visibleCount, setVisibleCount] = useState(MAX_VISIBLE_SLOTS);
  const activeIndex = hovered ?? positionIndex;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setVisibleCount(mq.matches ? MAX_VISIBLE_SLOTS : 3);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // 把当前高亮项同步给父级（全屏背景跟随）
  useEffect(() => {
    onActiveChange?.(activeIndex);
  }, [activeIndex, onActiveChange]);

  // 轮播停用（切换到另一视图）时清空悬停状态，避免返回后高亮/暂停残留
  useEffect(() => {
    if (!enabled) {
      setHovered(null);
      setPaused(false);
    }
  }, [enabled]);

  // 首尾循环时瞬时归位，避免整条轨道反向飞回
  const jumpTo = useCallback((index: number) => {
    setHovered(null);
    setTransitions(false);
    setPositionIndex(index);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setTransitions(true));
    });
  }, []);

  // 自动播放：悬停轮播区域时暂停
  useEffect(() => {
    if (!enabled || paused || total <= 1) return;
    const timer = window.setTimeout(() => {
      if (positionIndex >= total - 1) {
        jumpTo(0);
      } else {
        setPositionIndex(positionIndex + 1);
      }
    }, CAROUSEL_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [enabled, paused, total, positionIndex, jumpTo]);

  const goTo = (index: number) => {
    setHovered(null);
    setPositionIndex(index);
  };

  const step = (direction: number) => {
    const next = (positionIndex + direction + total) % total;
    if (Math.abs(next - positionIndex) > 1) {
      jumpTo(next);
    } else {
      goTo(next);
    }
  };

  // 左对齐窗口：当前项贴最左侧，窗口随当前项前进
  const windowStart = Math.min(positionIndex, Math.max(0, total - visibleCount));

  return (
    <div
      className="relative w-full"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        setHovered(null);
      }}
    >
      <div
        className="relative w-full"
        style={
          {
            '--card-w': 'clamp(75px, 8vw, 115px)',
            '--slot-gap': 'calc(var(--card-w) * 1.12)',
            height: 'calc(var(--card-w) * 1.7)',
          } as CSSProperties
        }
      >
        {items.map((item, i) => {
          const slot = i - windowStart;
          const visible = slot >= 0 && slot < visibleCount;
          const isActive = i === activeIndex;
          const isHovered = hovered === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onActivate?.(i)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(prev => (prev === i ? null : prev))}
              aria-label={item.ariaLabel}
              className={`absolute bottom-0 left-0 origin-bottom overflow-hidden rounded-lg border ${
                transitions ? 'transition-all duration-500 ease-out' : 'transition-none'
              } ${
                isActive
                  ? 'border-[#CEA472]/70 shadow-[0_18px_45px_-12px_rgba(206,164,114,0.55)]'
                  : 'border-white/10'
              }`}
              style={{
                width: 'var(--card-w)',
                height: 'calc(var(--card-w) * 1.5)',
                transform: `translateX(calc(${slot} * var(--slot-gap))) scale(${isHovered ? 1.15 : 1})`,
                opacity: visible ? (isActive ? 1 : 0.6) : 0,
                zIndex: isHovered ? 40 : isActive ? 30 : 20,
                pointerEvents: visible ? 'auto' : 'none',
                willChange: 'transform, opacity',
              }}
            >
              {item.image && (
                <img src={item.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
              <div
                className={`absolute inset-0 bg-black/40 transition-opacity duration-500 ${
                  isActive ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <div className="absolute inset-x-0 bottom-0 p-1.5 text-left md:p-2.5">{item.label}</div>
              {isActive && (
                <div className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#CEA472] shadow-[0_0_8px_rgba(206,164,114,0.9)]" />
              )}
            </button>
          );
        })}

        {/* 超过 5 项时显示两侧 PREV / NEXT */}
        {total > MAX_VISIBLE_SLOTS && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="上一组"
              className="group absolute inset-y-0 left-0 z-40 hidden w-12 cursor-pointer md:block"
            >
              <span className="absolute left-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-xs font-medium tracking-wider text-white/40 transition-colors group-hover:text-[#CEA472]">
                ← PREV
              </span>
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="下一组"
              className="group absolute inset-y-0 right-0 z-40 hidden w-12 cursor-pointer md:block"
            >
              <span className="absolute right-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-xs font-medium tracking-wider text-white/40 transition-colors group-hover:text-[#CEA472]">
                NEXT →
              </span>
            </button>
          </>
        )}
      </div>

      {/* 底部轮播指示圆点 */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={item.dotLabel}
            className={`rounded-full transition-all duration-300 ${
              i === activeIndex ? 'h-2 w-6 bg-[#CEA472]' : 'h-2 w-2 bg-[#CEA472]/30 hover:bg-[#CEA472]/50'
            }`}
          />
        ))}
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
  onActiveDayChange,
  onOpenDay,
  enabled,
}: {
  trip: TripData;
  onActiveDayChange: (index: number) => void;
  onOpenDay: (index: number) => void;
  enabled: boolean;
}) {
  const fallback = trip.cover ? imageUrl(trip.cover) : '';
  const items: CarouselItem[] = trip.days.map(day => ({
    image: (day.photos && day.photos[0]) || fallback,
    ariaLabel: `查看 Day ${day.index}`,
    dotLabel: `跳转到 Day ${day.index}`,
    label: (
      <>
        <div className="text-[8px] uppercase tracking-wider text-[#CEA472] md:text-[10px]">
          Day {String(day.index).padStart(2, '0')}
        </div>
        <div className="text-[8px] text-white/80 md:text-[10px]">
          {day.date.slice(5, 10).replace('-', '.')}
        </div>
      </>
    ),
  }));

  return (
    <>
      {/* 顶部返回 */}
      <div className="absolute top-16 left-0 right-0 z-20">
        <div className="mx-auto flex max-w-7xl items-center px-5 md:px-6">
          <Link
            href="/notes"
            aria-label="返回旅行集"
            className="inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            返回旅行集
          </Link>
        </div>
      </div>

      {/* 底部：左侧标题 + 右侧 Day 轮播 */}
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

            {/* 右侧：Day 轮播（与 DayN 视图共用同一组件） */}
            <div className="w-full md:w-[62%] md:flex-shrink-0">
              <TripCarousel
                items={items}
                onActiveChange={onActiveDayChange}
                onActivate={onOpenDay}
                enabled={enabled}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ===================== 日期详情 =====================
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
  const [activePhoto, setActivePhoto] = useState(0);

  // 背景跟随当前轮播照片切换：保留上一张做交叉淡入，避免闪黑
  const fallback = trip.cover ? imageUrl(trip.cover) : '';
  const currentPhoto = photos[activePhoto] || fallback;
  const lastPhotoRef = useRef(currentPhoto);
  const [prevPhoto, setPrevPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (currentPhoto && currentPhoto !== lastPhotoRef.current) {
      setPrevPhoto(lastPhotoRef.current || null);
      lastPhotoRef.current = currentPhoto;
    }
  }, [currentPhoto]);

  const items: CarouselItem[] = photos.map((src, i) => ({
    image: src,
    ariaLabel: `查看第 ${i + 1} 张照片`,
    dotLabel: `跳转到第 ${i + 1} 张照片`,
    label: (
      <div className="text-[8px] uppercase tracking-wider text-[#CEA472] md:text-[10px]">
        {String(i + 1).padStart(2, '0')}
        <span className="ml-1 text-white/40">/ {String(photos.length).padStart(2, '0')}</span>
      </div>
    ),
  }));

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

      {/* 顶部：返回 */}
      <div className="absolute inset-x-0 top-16 z-30 md:top-20">
        <div className="mx-auto flex max-w-7xl items-center px-5 md:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            返回行程
          </button>
        </div>
      </div>

      {/* 底部：左侧 Day 信息 + 右侧照片轮播（与总览布局一致） */}
      <div className="absolute inset-x-0 bottom-0 z-20">
        <div className="mx-auto max-w-7xl px-5 pb-10 md:px-6 md:pb-14">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            {/* 左下角 Day 信息（与总览标题/日期样式保持一致） */}
            <div className="md:w-[34%] md:flex-shrink-0">
              <div
                className="mb-4 whitespace-nowrap text-4xl font-black leading-[0.95] tracking-tight text-white md:text-5xl lg:text-6xl xl:text-7xl"
                style={{ fontFamily: "'Playfair Display', 'Times New Roman', serif" }}
              >
                Day {String(day.index).padStart(2, '0')}
              </div>
              <div className="text-sm tracking-wide text-[#CEA472]/90 md:text-base">
                {day.date.replace(/-/g, '.')}
              </div>
            </div>

            {/* 右侧：当日照片轮播（与总览共用同一组件） */}
            <div className="w-full md:w-[62%] md:flex-shrink-0">
              <TripCarousel
                items={items}
                onActiveChange={setActivePhoto}
                enabled={active}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
