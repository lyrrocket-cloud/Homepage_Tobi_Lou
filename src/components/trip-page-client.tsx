'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, Footprints, Mountain, ChevronLeft, ChevronRight, Play, SkipForward } from 'lucide-react';
import { TripMap } from '@/components/trip-map';
import { DayCard } from '@/components/day-card';
import { DayFullscreen } from '@/components/day-fullscreen';
import type { TripData } from '@/lib/trips';

interface TripPageClientProps {
  trip: TripData;
}

// 把 storage key 转成 image proxy URL
function imageUrl(key: string): string {
  if (key.startsWith('/api/image/')) return key;
  return `/api/image/${encodeURIComponent(key)}`;
}

// 给每个 Day 的 photos 加 image proxy 前缀
function withImageUrls(trip: TripData): TripData {
  return {
    ...trip,
    days: trip.days.map(d => ({
      ...d,
      photos: d.photos?.map(imageUrl),
    })),
  };
}

export function TripPageClient({ trip }: TripPageClientProps) {
  const fullTrip = withImageUrls(trip);
  const [activeDay, setActiveDay] = useState(-1);
  const [fullscreenDay, setFullscreenDay] = useState<number | null>(null);
  const [autoExpanded, setAutoExpanded] = useState<Set<number>>(new Set());
  const dayRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScroll = useRef(false);

  // IntersectionObserver 跟踪最靠近视口中心的 Day
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScroll.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => {
            const center = window.innerHeight / 2;
            const rectA = a.boundingClientRect;
            const rectB = b.boundingClientRect;
            return (
              Math.abs(rectA.top + rectA.height / 2 - center) -
              Math.abs(rectB.top + rectB.height / 2 - center)
            );
          });
        if (visible[0]) {
          const el = visible[0].target as HTMLElement;
          const idx = Number(el.dataset.dayIdx);
          if (!Number.isNaN(idx)) setActiveDay(idx);
        }
      },
      {
        root: container,
        threshold: [0.3, 0.5, 0.7],
        rootMargin: '-20% 0px -30% 0px',
      }
    );

    dayRefs.current.forEach((r) => r && observer.observe(r));
    return () => observer.disconnect();
  }, [fullTrip.days.length]);

  const scrollToDay = useCallback((idx: number) => {
    const container = scrollContainerRef.current;
    const el = dayRefs.current[idx];
    if (!container || !el) return;
    isProgrammaticScroll.current = true;
    setActiveDay(idx);
    // 自动展开这个 Day
    setAutoExpanded(prev => new Set(prev).add(idx));
    container.scrollTo({ top: el.offsetTop - 40, behavior: 'smooth' });
    setTimeout(() => { isProgrammaticScroll.current = false; }, 650);
  }, []);

  const handleFullscreenClose = () => {
    if (fullscreenDay != null) scrollToDay(fullscreenDay);
    setFullscreenDay(null);
  };

  return (
    <div className="min-h-screen bg-transparent text-white relative z-10">
      {/* Hero Carousel — 参考图风格 */}
      <TripHeroCarousel
        trip={fullTrip}
        activeDay={activeDay}
        onJump={scrollToDay}
      />

      {/* 主内容：左地图常驻 + 右 Day 列表滚动 */}
      <main className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row gap-0">
          {/* 左：TripMap 常驻（桌面端 sticky 整屏） */}
          <aside className="md:w-1/2 md:flex-none md:sticky md:top-0 md:self-start md:h-screen">
            <div className="h-[420px] md:h-full w-full">
              <TripMap
                trip={fullTrip}
                activeDayIndex={activeDay}
                onDayClick={scrollToDay}
              />
            </div>
          </aside>

          {/* 右：Day 列表 + Day 导航 sticky bar */}
          <div
            className="md:w-1/2 md:flex-none md:h-screen flex flex-col"
          >
            {/* Day 导航点 sticky bar */}
            <div className="md:sticky md:top-0 z-20 bg-[#0a0a0f]/85 backdrop-blur-md border-b border-[#CEA472]/15 px-6 md:px-8 py-3">
              <DayNavBar
                days={fullTrip.days}
                activeDay={activeDay}
                onJump={scrollToDay}
              />
            </div>

            {/* 滚动容器 */}
            <div
              ref={scrollContainerRef}
              className="flex-1 md:overflow-y-auto px-6 py-6 md:py-8 space-y-6"
            >
              {fullTrip.days.map((day, i) => (
                <div
                  key={day.index}
                  ref={(el) => { dayRefs.current[i] = el; }}
                  data-day-idx={i}
                >
                  <DayCard
                    day={day}
                    isActive={activeDay === i}
                    onEnterFullscreen={() => setFullscreenDay(i)}
                    forceExpand={autoExpanded.has(i)}
                  />
                </div>
              ))}
              <div className="h-32 flex items-center justify-center text-[#CEA472]/40 text-sm">
                — 行程结束 —
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* 方案 C：全屏 Slide */}
      {fullscreenDay != null && (
        <DayFullscreen
          trip={fullTrip}
          startDayIndex={fullscreenDay}
          onClose={handleFullscreenClose}
        />
      )}
    </div>
  );
}

// ===================== Hero Carousel =====================
function TripHeroCarousel({
  trip,
  activeDay,
  onJump,
}: {
  trip: TripData;
  activeDay: number;
  onJump: (idx: number) => void;
}) {
  const [heroIdx, setHeroIdx] = useState(0);
  const total = trip.days.length;
  const currentDay = trip.days[heroIdx];

  const prev = () => setHeroIdx(i => (i - 1 + total) % total);
  const next = () => setHeroIdx(i => (i + 1) % total);

  // Hero 大图：当前 Day 的 cover（取第一张图，或用 trip.cover）
  const heroImg =
    (currentDay?.photos && currentDay.photos[0]) ||
    (trip.cover ? imageUrl(trip.cover) : '');

  // 右下精选卡片区域 — 显示 4 张（当前、下、下下、下下下）
  const cardDays = Array.from({ length: 4 }, (_, i) => (heroIdx + i) % total);

  return (
    <header className="relative h-[70vh] md:h-[85vh] w-full overflow-hidden">
      {/* 全屏背景图 */}
      {heroImg && (
        <img
          key={heroIdx}
          src={heroImg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ animation: 'heroFade 0.9s ease-out' }}
        />
      )}
      {/* 蒙版 */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/30 to-black/80" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/10 to-transparent" />

      {/* 顶部导航条 */}
      <div className="absolute top-0 left-0 right-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-white/80 hover:text-white transition-colors text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            返回首页
          </Link>
          <div className="flex items-center gap-6 text-white/70 text-xs tracking-wider uppercase">
            <span className="hidden md:inline">Overview</span>
            <span className="hidden md:inline">Itinerary</span>
            <span className="hidden md:inline">Gallery</span>
            <span className="hidden md:inline">Map</span>
          </div>
        </div>
      </div>

      {/* 主内容：左侧大标题 + 右侧卡片 */}
      <div className="relative z-10 h-full max-w-7xl mx-auto px-6 flex flex-col justify-end pb-20 md:pb-16">
        <div className="flex flex-col md:flex-row md:items-end md:gap-12">
          {/* 左侧文字区 */}
          <div className="md:w-[45%] flex-shrink-0 mb-8 md:mb-0">
            {/* 小标签 */}
            <div className="mb-4 flex items-center gap-3 text-[#CEA472]/80 text-xs tracking-[0.25em] uppercase">
              <span className="inline-block w-10 h-[1px] bg-[#CEA472]/50" />
              {trip.destination || trip.date || trip.title}
            </div>

            {/* 主标题：巨大衬线字 */}
            <h1
              key={heroIdx + '-title'}
              className="text-6xl md:text-8xl font-black leading-[0.95] tracking-tight text-white mb-4"
              style={{
                fontFamily: "'Playfair Display', 'Times New Roman', serif",
                animation: 'heroSlideUp 0.8s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {trip.title
                .replace('广东香港 · ', '')
                .replace('2026-10', '')
                .trim() || trip.title}
            </h1>

            {/* Day 副标题 */}
            <div
              key={heroIdx + '-sub'}
              className="text-[#CEA472]/90 text-sm md:text-base mb-5 tracking-wide"
              style={{ animation: 'heroSlideUp 0.8s 0.1s cubic-bezier(0.22, 1, 0.36, 1) both' }}
            >
              {currentDay?.title} {currentDay?.subtitle && ` · ${currentDay.subtitle}`}
            </div>

            {/* 描述文字（自动生成的极简描述，不是脑补） */}
            <p
              className="text-white/60 text-sm leading-relaxed max-w-md mb-7"
              style={{ animation: 'heroSlideUp 0.8s 0.2s cubic-bezier(0.22, 1, 0.36, 1) both' }}
            >
              {trip.stats?.days} days · {trip.days.length} days · {trip.destination}
            </p>

            {/* 两个按钮 */}
            <div
              className="flex items-center gap-4"
              style={{ animation: 'heroSlideUp 0.8s 0.3s cubic-bezier(0.22, 1, 0.36, 1) both' }}
            >
              <button
                onClick={() => { onJump(heroIdx); /* 触发 Day 列表滚动 */ }}
                className="inline-flex items-center gap-2 bg-[#CEA472] text-[#0a0a0f] px-5 py-2.5 text-sm font-semibold rounded-full hover:bg-[#CEA472]/90 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                开始 Day {currentDay?.index}
              </button>
              <button
                onClick={next}
                className="inline-flex items-center gap-2 border border-white/30 text-white/80 px-5 py-2.5 text-sm rounded-full hover:border-white/60 hover:text-white transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
                下一站
              </button>
            </div>
          </div>

          {/* 右侧精选卡片横滑 */}
          <div className="md:w-[55%] flex-shrink-0 relative">
            <div className="flex items-end gap-3 md:gap-4 justify-end overflow-hidden">
              {cardDays.map((di, pos) => {
                const day = trip.days[di];
                const cardImg = (day.photos && day.photos[Math.min(2, day.photos.length - 1)]) || heroImg;
                const isActive = pos === 0;
                return (
                  <button
                    key={di}
                    onClick={() => {
                      setHeroIdx(di);
                      onJump(di);
                    }}
                    className={`relative flex-shrink-0 rounded-lg overflow-hidden cursor-pointer
                      transition-all duration-500 ease-out
                      ${isActive ? 'w-36 md:w-48 h-56 md:h-72 opacity-100' : 'w-24 md:w-28 h-40 md:h-48 opacity-55 hover:opacity-80'}`}
                    style={{ animation: `heroCardIn 0.6s ${pos * 0.08}s cubic-bezier(0.22, 1, 0.36, 1) both` }}
                  >
                    <img
                      src={cardImg}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-2 md:p-3">
                      <div className="text-[#CEA472] text-[9px] md:text-[10px] tracking-wider uppercase mb-0.5">
                        Day {String(day.index).padStart(2, '0')}
                      </div>
                      <div className="text-white text-[11px] md:text-xs font-semibold leading-tight">
                        {day.title.replace(/Day \d+/, '').trim() || day.title}
                      </div>
                      <div className="text-white/50 text-[9px] md:text-[10px] mt-0.5">
                        {day.date.slice(5, 10)}
                      </div>
                    </div>
                    {/* 激活卡片标记 */}
                    {isActive && (
                      <div className="absolute top-2 left-2 w-2 h-2 rounded-full bg-[#CEA472] shadow-[0_0_8px_rgba(206,164,114,0.8)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 底栏分页器 */}
        <div className="mt-10 flex items-center justify-between border-t border-white/10 pt-5">
          <div className="flex items-center gap-3">
            <button
              onClick={prev}
              className="w-9 h-9 rounded-full border border-white/25 flex items-center justify-center text-white/70 hover:border-white/50 hover:text-white transition-colors"
              aria-label="上一站"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={next}
              className="w-9 h-9 rounded-full border border-white/25 flex items-center justify-center text-white/70 hover:border-white/50 hover:text-white transition-colors"
              aria-label="下一站"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 进度条 */}
          <div className="flex-1 mx-6 max-w-md h-[2px] bg-white/10 relative overflow-hidden">
            <div
              className="absolute top-0 left-0 h-full bg-[#CEA472] transition-all duration-700 ease-out"
              style={{ width: `${((heroIdx + 1) / total) * 100}%` }}
            />
            {/* 节点 */}
            <div className="absolute inset-0 flex items-center justify-between">
              {trip.days.map((_, i) => (
                <button
                  key={i}
                  onClick={() => { setHeroIdx(i); onJump(i); }}
                  className={`w-1.5 h-1.5 rounded-full transition-all
                    ${i <= heroIdx ? 'bg-[#CEA472] scale-100' : 'bg-white/30'}`}
                  aria-label={`跳 Day ${i + 1}`}
                />
              ))}
            </div>
          </div>

          {/* 页码 */}
          <div className="text-white/70 text-sm tracking-wider font-mono">
            <span className="text-[#CEA472] text-lg font-bold">{String(heroIdx + 1).padStart(2, '0')}</span>
            <span className="text-white/30"> / {String(total).padStart(2, '0')}</span>
          </div>
        </div>
      </div>

      {/* 背景淡入动画 */}
      <style jsx global>{`
        @keyframes heroFade {
          0% { opacity: 0; transform: scale(1.06); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes heroSlideUp {
          0% { opacity: 0; transform: translateY(24px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes heroCardIn {
          0% { opacity: 0; transform: translateY(16px) scale(0.92); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </header>
  );
}

function StatChip({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#CEA472]/5 border border-[#CEA472]/20 text-sm">
      <span className="text-[#CEA472]/70">{icon}</span>
      <span className="text-[#FFFFFF]/50 text-xs">{label}</span>
      <span className="text-[#CEA472] font-medium">{value}</span>
    </div>
  );
}

// Day 导航 sticky bar — 进度条 + Day 点 + 当前日期
function DayNavBar({
  days,
  activeDay,
  onJump,
}: {
  days: { index: number; date: string }[];
  activeDay: number;
  onJump: (idx: number) => void;
}) {
  const total = days.length;
  const progress = activeDay >= 0 ? (activeDay + 1) / total : 0;
  const current = activeDay >= 0 ? days[activeDay] : null;

  return (
    <div className="flex items-center gap-4">
      {/* 当前 Day 标签 */}
      <div className="flex-shrink-0">
        <div className="text-[10px] tracking-wider uppercase text-[#CEA472]/50">
          {activeDay >= 0 ? `Day ${String(activeDay + 1).padStart(2, '0')} / ${total}` : '规划你的行程'}
        </div>
        {current && (
          <div className="text-xs text-[#CEA472]/80 mt-0.5">
            {current.date.slice(0, 10)}
          </div>
        )}
      </div>

      {/* Day 点 + 进度条 */}
      <div className="flex-1 relative">
        {/* 背景线 */}
        <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-[#CEA472]/15 -translate-y-1/2" />
        {/* 前景进度线 */}
        <div
          className="absolute top-1/2 left-0 h-[2px] bg-[#CEA472] -translate-y-1/2 transition-all duration-700 ease-out"
          style={{ width: `${progress * 100}%`, maxWidth: activeDay >= 0 ? '100%' : '0%' }}
        />
        {/* Day 点 */}
        <div className="relative flex justify-between">
          {days.map((day, i) => {
            const isActive = i === activeDay;
            const isPast = i < activeDay;
            return (
              <button
                key={day.index}
                onClick={() => onJump(i)}
                className="group relative flex items-center justify-center"
                aria-label={`Day ${day.index}`}
              >
                <span
                  className={`w-3 h-3 rounded-full border-2 transition-all duration-400
                    ${isActive
                      ? 'bg-[#CEA472] border-[#CEA472] scale-125 shadow-[0_0_10px_rgba(206,164,114,0.6)]'
                      : isPast
                        ? 'bg-[#0a0a0f] border-[#CEA472]'
                        : 'bg-[#0a0a0f] border-[#CEA472]/30 group-hover:border-[#CEA472]/70'
                    }`}
                />
                {/* 悬浮 Tooltip */}
                <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap
                  text-[10px] text-[#CEA472]/80 bg-[#0a0a0f]/90 px-2 py-0.5 rounded
                  opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none
                  border border-[#CEA472]/20">
                  {day.date.slice(5, 10)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
