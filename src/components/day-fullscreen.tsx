'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, Calendar, MapPin } from 'lucide-react';
import type { TripData } from '@/lib/trips';
import { prefersReducedMotion } from '@/lib/prefers-reduced-motion';

interface DayFullscreenProps {
  trip: TripData;
  startDayIndex?: number;  // 从哪个 day 开始
  onClose: () => void;
}

/**
 * 方案 C：全屏 Snap Slide 浏览模式
 * 点击 Day 卡片 "按天全屏浏览" 进入
 * 每屏一个 Day，scroll-snap 自动翻页，底部进度点
 */
export function DayFullscreen({ trip, startDayIndex = 0, onClose }: DayFullscreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [currentDay, setCurrentDay] = useState(startDayIndex);

  // 键盘导航
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') goToDay(currentDay + 1);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') goToDay(currentDay - 1);
    };
    window.addEventListener('keydown', handler);
    // 锁定 body scroll
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = prev;
    };
  }, [currentDay]);

  const goToDay = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(idx, trip.days.length - 1));
    setCurrentDay(clamped);
    const container = containerRef.current;
    if (container) {
      const slide = container.children[clamped] as HTMLElement;
      if (slide)
        container.scrollTo({
          top: slide.offsetTop,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
    }
  }, [trip.days.length]);

  // 跟踪 scroll 位置更新 currentDay
  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const slideH = container.clientHeight;
    const idx = Math.round(container.scrollTop / slideH);
    if (idx !== currentDay) setCurrentDay(idx);
  }, [currentDay]);

  return (
    <div className="fixed inset-0 z-[100] bg-[#0a0a0f]" role="dialog" aria-modal="true">
      {/* 顶部栏 */}
      <div className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4 bg-gradient-to-b from-[#0a0a0f] to-transparent pointer-events-none">
        <div className="text-[#CEA472]/90 text-sm font-medium pointer-events-auto">
          {trip.title} · Day {currentDay + 1}/{trip.days.length}
        </div>
        <button
          onClick={onClose}
          className="pointer-events-auto w-10 h-10 rounded-full border border-[#CEA472]/30
            bg-black/40 backdrop-blur-sm flex items-center justify-center
            text-[#CEA472] hover:bg-[#CEA472]/20 transition-colors"
          aria-label="退出全屏浏览"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 左右导航按钮 */}
      <button
        onClick={() => goToDay(currentDay - 1)}
        disabled={currentDay === 0}
        className="fixed left-4 top-1/2 -translate-y-1/2 z-20
          w-12 h-12 rounded-full border border-[#CEA472]/30 bg-black/40 backdrop-blur-sm
          flex items-center justify-center text-[#CEA472]
          hover:bg-[#CEA472]/20 transition-colors
          disabled:opacity-20 disabled:cursor-not-allowed"
        aria-label="上一天"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>
      <button
        onClick={() => goToDay(currentDay + 1)}
        disabled={currentDay === trip.days.length - 1}
        className="fixed right-4 top-1/2 -translate-y-1/2 z-20
          w-12 h-12 rounded-full border border-[#CEA472]/30 bg-black/40 backdrop-blur-sm
          flex items-center justify-center text-[#CEA472]
          hover:bg-[#CEA472]/20 transition-colors
          disabled:opacity-20 disabled:cursor-not-allowed"
        aria-label="下一天"
      >
        <ChevronRight className="w-6 h-6" />
      </button>

      {/* Snap 容器 */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full w-full overflow-y-auto scroll-smooth snap-y snap-mandatory"
      >
        {trip.days.map((day, i) => {
          const isVisible = i === currentDay;
          return (
            <DaySlide key={day.index} day={day} isVisible={isVisible} />
          );
        })}
      </div>

      {/* 底部进度点 */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-4 py-2
        bg-black/40 backdrop-blur-sm rounded-full border border-[#CEA472]/20">
        {trip.days.map((_, i) => (
          <button
            key={i}
            onClick={() => goToDay(i)}
            aria-label={`跳转到 Day ${i + 1}`}
            className={`w-2 h-2 rounded-full transition-all duration-300
              ${i === currentDay ? 'bg-[#CEA472] w-6' : 'bg-[#CEA472]/30 hover:bg-[#CEA472]/60'}`}
          />
        ))}
        <span className="ml-3 text-[#CEA472]/60 text-xs">
          ↓ 滚动 / ← → 键
        </span>
      </div>
    </div>
  );
}

/** 单个 Day Slide */
function DaySlide({ day, isVisible }: { day: TripData['days'][number]; isVisible: boolean }) {
  const dateStr = day.date.slice(0, 10);
  return (
    <section className="h-screen w-full snap-start snap-always flex items-center justify-center px-6 md:px-16 py-24">
      <div
        className={`max-w-5xl w-full transition-all duration-700 ease-out
          ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}
      >
        {/* 标题 */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="w-10 h-10 rounded-full bg-[#CEA472] text-[#0a0a0f]
              flex items-center justify-center font-bold shadow-[0_0_20px_rgba(206,164,114,0.4)]">
              {day.index}
            </span>
            <h2 className="text-3xl md:text-5xl font-bold text-white tracking-tight">
              {day.title}
            </h2>
          </div>
          <div className="flex items-center gap-4 text-[#CEA472]/70 text-sm">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {dateStr}
            </span>
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              {day.coords[1].toFixed(2)}°N, {Math.abs(day.coords[0]).toFixed(2)}°W
            </span>
            {day.subtitle && <span className="text-[#CEA472]/50">· {day.subtitle}</span>}
          </div>
        </div>

        {/* 图片网格 */}
        {day.photos && day.photos.length > 0 && (
          <div className="grid grid-cols-3 md:grid-cols-4 gap-3 mb-8">
            {day.photos.slice(0, 8).map((src, i) => (
              <div
                key={i}
                className={`relative aspect-[3/2] rounded-lg overflow-hidden bg-[#CEA472]/5
                  transition-all duration-500 ease-out
                  ${isVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'}`}
                style={{ transitionDelay: `${Math.min(i, 6) * 60 + 100}ms` }}
              >
                <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
              </div>
            ))}
          </div>
        )}

        {/* 正文 */}
        {day.body && (
          <p
            className={`text-[#FFFFFF]/80 text-base md:text-lg leading-relaxed max-w-3xl
              transition-all duration-700 ease-out
              ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}
            style={{ transitionDelay: '500ms' }}
          >
            {day.body}
          </p>
        )}
      </div>
    </section>
  );
}
