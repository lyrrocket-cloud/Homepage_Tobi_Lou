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
  const [activeDay, setActiveDay] = useState(0);
  const [fullscreenDay, setFullscreenDay] = useState<number | null>(null);

  // Hero 点击 Day 卡片 / 地图 marker / DayNavBar 节点 → 同步地图高亮
  const scrollToDay = useCallback((idx: number) => {
    setActiveDay(idx);
  }, []);

  const handleFullscreenClose = () => {
    if (fullscreenDay != null) scrollToDay(fullscreenDay);
    setFullscreenDay(null);
  };

  return (
    <div className="min-h-screen bg-transparent text-white relative z-10">
      {/* 返回导航（轻量） */}
      <div className="sticky top-0 z-40 bg-[#0a0a0f]/70 backdrop-blur-md border-b border-[#CEA472]/10">
        <div className="max-w-7xl mx-auto px-6 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-white/70 hover:text-white transition-colors text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            返回首页
          </Link>
        </div>
      </div>

      {/* 地图（在 Hero 上方） */}
      <section className="relative">
        <TripMap
          trip={fullTrip}
          activeDayIndex={activeDay}
          onDayClick={scrollToDay}
        />
      </section>

      {/* Hero：翻页轮播 / 总览 二选一 */}
      <TripHeroCarousel
        trip={fullTrip}
        activeDay={activeDay}
        onJump={scrollToDay}
      />

      {/* 全屏浏览 */}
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
  const [mode, setMode] = useState<'overview' | 'slideshow'>('overview');
  const [heroIdx, setHeroIdx] = useState(activeDay >= 0 ? activeDay : 0);
  const total = trip.days.length;
  const currentDay = trip.days[heroIdx];

  const prev = () => setHeroIdx(i => (i - 1 + total) % total);
  const next = () => setHeroIdx(i => (i + 1) % total);

  // Hero 大图：当前 Day 的 cover
  const heroImg =
    (currentDay?.photos && currentDay.photos[0]) ||
    (trip.cover ? imageUrl(trip.cover) : '');

  // Overview 统计
  const totalPhotos = trip.days.reduce((s, d) => s + (d.photos?.length || 0), 0);
  const dateRange = trip.days.length >= 2
    ? `${trip.days[0].date.slice(5, 10)} → ${trip.days[total - 1].date.slice(5, 10)}`
    : trip.date || '';

  return (
    <header className="relative h-[70vh] md:h-[80vh] w-full overflow-hidden">
      {/* 全屏背景图 — slideshow 模式显示当前 Day 图，overview 模式显示 trip cover */}
      {heroImg && mode === 'slideshow' && (
        <img
          key={'s' + heroIdx}
          src={heroImg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ animation: 'heroFade 0.9s ease-out' }}
        />
      )}
      {/* overview 模式用第一个 Day 图做静态背景 */}
      {mode === 'overview' && heroImg && (
        <img
          key="ov-bg"
          src={heroImg}
          alt=""
          className="absolute inset-0 w-full h-full object-cover brightness-75"
        />
      )}
      {/* 蒙版 */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/85" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/20 to-transparent" />

      {/* ========== 内容区 ========== */}
      <div className="relative z-10 h-full max-w-7xl mx-auto px-6 flex flex-col justify-end pb-20 md:pb-14">

        {/* ----- Slideshow 模式 ----- */}
        {mode === 'slideshow' && (
          <div
            className="md:max-w-[55%]"
            key={'sl-' + heroIdx}
            style={{ animation: 'heroSlideUp 0.8s cubic-bezier(0.22, 1, 0.36, 1)' }}
          >
            {/* 小标签 */}
            <div className="mb-4 flex items-center gap-3 text-[#CEA472]/80 text-xs tracking-[0.25em] uppercase">
              <span className="inline-block w-10 h-[1px] bg-[#CEA472]/50" />
              {trip.destination || trip.date || trip.title}
            </div>

            {/* 主标题：巨大衬线字 */}
            <h1
              className="text-5xl md:text-7xl font-black leading-[0.95] tracking-tight text-white mb-4"
              style={{ fontFamily: "'Playfair Display', 'Times New Roman', serif" }}
            >
              {trip.title.replace('广东香港 · ', '').replace('2026-10', '').trim() || trip.title}
            </h1>

            {/* Day 副标题 */}
            <div className="text-[#CEA472]/90 text-sm md:text-base tracking-wide">
              Day {String(currentDay?.index).padStart(2, '0')}
              {currentDay?.subtitle && ` · ${currentDay.subtitle}`}
              {currentDay && !currentDay.subtitle && currentDay.title.replace(/Day \d+/, '').trim() &&
                ` · ${currentDay.title.replace(/Day \d+/, '').trim()}`}
            </div>
          </div>
        )}

        {/* ----- Overview 模式 ----- */}
        {mode === 'overview' && (
          <div className="w-full" style={{ animation: 'heroSlideUp 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}>
            {/* 标题 + stats */}
            <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-8 gap-4">
              <div>
                <div className="mb-3 flex items-center gap-3 text-[#CEA472]/80 text-xs tracking-[0.25em] uppercase">
                  <span className="inline-block w-10 h-[1px] bg-[#CEA472]/50" />
                  Trip Overview · {dateRange}
                </div>
                <h1
                  className="text-5xl md:text-7xl font-black leading-[0.95] tracking-tight text-white"
                  style={{ fontFamily: "'Playfair Display', 'Times New Roman', serif" }}
                >
                  {trip.title.replace('广东香港 · ', '').replace('2026-10', '').trim() || trip.title}
                </h1>
              </div>
              <div className="flex items-center gap-6 text-white/70 text-sm">
                <div><span className="text-[#CEA472] font-bold text-lg">{total}</span> days</div>
                <div className="w-px h-5 bg-white/20" />
                <div><span className="text-[#CEA472] font-bold text-lg">{totalPhotos}</span> photos</div>
                {trip.stats?.distance != null && (
                  <>
                    <div className="w-px h-5 bg-white/20" />
                    <div><span className="text-[#CEA472] font-bold text-lg">{trip.stats.distance}</span> km</div>
                  </>
                )}
              </div>
            </div>

            {/* Day 缩略图网格 */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4">
              {trip.days.map((day, i) => {
                const dayImg = day.photos?.[0] || heroImg;
                const photoCount = day.photos?.length || 0;
                return (
                  <button
                    key={i}
                    onClick={() => { setHeroIdx(i); setMode('slideshow'); onJump(i); }}
                    className="group relative aspect-[4/5] rounded-lg overflow-hidden transition-transform duration-500 hover:-translate-y-1"
                  >
                    {dayImg && (
                      <img
                        src={dayImg}
                        alt=""
                        loading="lazy"
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
                    <div className="absolute inset-0 flex flex-col justify-between p-3 md:p-4">
                      <div className="flex items-start justify-between">
                        <span className="text-[10px] md:text-xs text-[#CEA472] font-bold tracking-wider">
                          DAY {String(day.index).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] md:text-xs text-white/60">
                          {day.date.slice(5, 10)}
                        </span>
                      </div>
                      <div>
                        <div className="text-white text-xs md:text-sm font-semibold leading-tight line-clamp-2">
                          {day.title.replace(/Day \d+/, '').trim() || day.title}
                        </div>
                        <div className="text-white/50 text-[10px] md:text-xs mt-1">
                          {photoCount} photos
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ========== 底栏（统一） ========== */}
        <div className="mt-8 md:mt-10 flex items-center justify-between border-t border-white/10 pt-5">
          {/* 模式切换 */}
          <div className="flex items-center gap-1 bg-white/5 rounded-full p-1 border border-white/10">
            <button
              onClick={() => setMode('overview')}
              className={`px-3 py-1 text-xs tracking-wider rounded-full transition-colors
                ${mode === 'overview' ? 'bg-[#CEA472] text-[#0a0a0f] font-semibold' : 'text-white/50 hover:text-white/80'}`}
            >
              OVERVIEW
            </button>
            <button
              onClick={() => { setMode('slideshow'); onJump(heroIdx); }}
              className={`px-3 py-1 text-xs tracking-wider rounded-full transition-colors
                ${mode === 'slideshow' ? 'bg-[#CEA472] text-[#0a0a0f] font-semibold' : 'text-white/50 hover:text-white/80'}`}
            >
              SLIDESHOW
            </button>
          </div>

          {/* Slideshow 的 < > + 进度条 */}
          {mode === 'slideshow' && (
            <>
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
              <div className="flex-1 mx-6 max-w-md h-[2px] bg-white/10 relative overflow-hidden hidden md:block">
                <div
                  className="absolute top-0 left-0 h-full bg-[#CEA472] transition-all duration-700 ease-out"
                  style={{ width: `${((heroIdx + 1) / total) * 100}%` }}
                />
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
            </>
          )}

          {/* Overview 模式的间隔占位 */}
          {mode === 'overview' && (
            <div className="hidden md:flex flex-1 mx-6 max-w-md h-[2px]" />
          )}
        </div>
      </div>

      {/* 动画 keyframes */}
      <style jsx global>{`
        @keyframes heroFade {
          0% { opacity: 0; transform: scale(1.06); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes heroSlideUp {
          0% { opacity: 0; transform: translateY(24px); }
          100% { opacity: 1; transform: translateY(0); }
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
