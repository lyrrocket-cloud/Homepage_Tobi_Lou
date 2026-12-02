'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, MapPin, Footprints, Mountain } from 'lucide-react';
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
    container.scrollTo({ top: el.offsetTop - 40, behavior: 'smooth' });
    setTimeout(() => { isProgrammaticScroll.current = false; }, 650);
  }, []);

  const handleFullscreenClose = () => {
    if (fullscreenDay != null) scrollToDay(fullscreenDay);
    setFullscreenDay(null);
  };

  return (
    <div className="min-h-screen bg-transparent text-white relative z-10">
      {/* 返回导航 */}
      <div className="sticky top-0 z-40 bg-[#0a0a0f]/80 backdrop-blur-md border-b border-[#CEA472]/10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[#CEA472]/80 hover:text-[#CEA472] transition-colors text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            返回首页
          </Link>
          <span className="text-[#CEA472]/30">|</span>
          <span className="text-[#CEA472]/90 text-sm font-medium truncate">
            {trip.title}
          </span>
        </div>
      </div>

      {/* Hero */}
      <header className="relative py-16 md:py-20 px-6 border-b border-[#CEA472]/10">
        <div className="max-w-7xl mx-auto">
          <div className="mb-3 text-[#CEA472]/60 text-sm tracking-wider uppercase">
            旅行展示 · Trip
          </div>
          <h1 className="text-4xl md:text-6xl font-bold text-white tracking-tight mb-4">
            {trip.title}
          </h1>
          {trip.subtitle && (
            <div className="text-xl text-[#CEA472]/80 font-light mb-8">
              {trip.subtitle}
            </div>
          )}

          {trip.stats && (
            <div className="flex flex-wrap gap-3">
              {trip.stats.distance != null && (
                <StatChip icon={<Footprints className="w-4 h-4" />} label="总里程" value={`${trip.stats.distance.toLocaleString()}km`} />
              )}
              {trip.stats.elevation != null && (
                <StatChip icon={<Mountain className="w-4 h-4" />} label="累计爬升" value={`${trip.stats.elevation.toLocaleString()}m`} />
              )}
              {trip.stats.steps != null && (
                <StatChip icon={<Footprints className="w-4 h-4" />} label="总步数" value={`${trip.stats.steps.toLocaleString()}`} />
              )}
              {trip.stats.days != null && (
                <StatChip icon={<MapPin className="w-4 h-4" />} label="行程" value={`${trip.stats.days} 天`} />
              )}
            </div>
          )}
        </div>
      </header>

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

          {/* 右：Day 列表 */}
          <div
            ref={scrollContainerRef}
            className="md:w-1/2 md:flex-none md:h-screen
              md:overflow-y-auto
              px-6 py-10 md:py-12 space-y-8"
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
                />
              </div>
            ))}
            <div className="h-32 flex items-center justify-center text-[#CEA472]/40 text-sm">
              — 行程结束 —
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

function StatChip({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#CEA472]/5 border border-[#CEA472]/20 text-sm">
      <span className="text-[#CEA472]/70">{icon}</span>
      <span className="text-[#FFFFFF]/50 text-xs">{label}</span>
      <span className="text-[#CEA472] font-medium">{value}</span>
    </div>
  );
}
