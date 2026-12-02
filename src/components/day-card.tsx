'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin, Calendar, Footprints, Mountain, Image as ImageIcon, Play } from 'lucide-react';
import type { TripDay } from '@/lib/trips';

interface DayCardProps {
  day: TripDay;
  isActive: boolean;
  onEnterFullscreen: () => void;
}

export function DayCard({ day, isActive, onEnterFullscreen }: DayCardProps) {
  const dateStr = day.date.slice(0, 10);
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  // 入场动画：滚动进入视口时触发一次
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`relative transition-all duration-500 ease-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}
        ${isActive
          ? 'bg-black/50 border-[#CEA472]/50 shadow-[0_0_30px_-5px_rgba(206,164,114,0.35)]'
          : 'bg-black/30 border-[#CEA472]/15 hover:bg-black/40 hover:border-[#CEA472]/25'
        }
        border rounded-lg p-6 md:p-8 backdrop-blur-sm
        group`}
      style={{ transitionDelay: visible ? `${Math.min(day.index - 1, 3) * 80}ms` : '0ms' }}
    >
      {/* Active 指示条 */}
      <div
        className={`absolute left-0 top-6 bottom-6 w-[2px] rounded-full transition-all duration-500
          ${isActive ? 'bg-[#CEA472] opacity-80' : 'bg-transparent'}`}
      />

      {/* 头部：Day 编号 + 标题 */}
      <div className="flex items-start gap-4 mb-5">
        <div
          className={`flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center
            font-bold text-lg border-2 transition-all duration-300
            ${isActive
              ? 'bg-[#CEA472] text-[#0a0a0f] border-[#CEA472] shadow-[0_0_16px_rgba(206,164,114,0.5)]'
              : 'bg-transparent text-[#CEA472] border-[#CEA472]/40'
            }`}
        >
          {day.index}
        </div>
        <div className="flex-1 min-w-0">
          <h3
            className={`text-xl md:text-2xl font-semibold leading-tight transition-colors
              ${isActive ? 'text-white' : 'text-[#FFFFFF]/90'}`}
          >
            {day.title}
          </h3>
          <div className="flex items-center gap-3 mt-1 text-xs text-[#FFFFFF]/50">
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {dateStr}
            </span>
            {day.subtitle && <span>· {day.subtitle}</span>}
          </div>
        </div>
      </div>

      {/* 图片网格（前 6 张 + "共 N 张" 提示） */}
      {day.photos && day.photos.length > 0 && (
        <div className="mb-5">
          <div className="grid grid-cols-3 gap-2">
            {day.photos.slice(0, 6).map((src, i) => (
              <div
                key={i}
                className={`relative aspect-[3/2] rounded-md overflow-hidden bg-[#CEA472]/10`}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                {i === 5 && (day.photos?.length ?? 0) > 6 && (
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-[#CEA472] text-sm font-medium">
                    +{(day.photos?.length ?? 6) - 6}
                  </div>
                )}
              </div>
            ))}
          </div>
          {(day.photos?.length ?? 0) > 6 && (
            <div className="text-[#FFFFFF]/40 text-xs mt-2">
              共 {day.photos?.length} 张照片
            </div>
          )}
        </div>
      )}

      {/* 统计行 */}
      {day.stats && (
        <div className="flex flex-wrap items-center gap-4 mb-4 text-[#CEA472]/70 text-xs">
          {day.stats.distance != null && (
            <span className="flex items-center gap-1.5">
              <Footprints className="w-3.5 h-3.5" />
              {day.stats.distance}km
            </span>
          )}
          {day.stats.elevation != null && (
            <span className="flex items-center gap-1.5">
              <Mountain className="w-3.5 h-3.5" />
              {day.stats.elevation}m
            </span>
          )}
          {day.stats.photos != null && (
            <span className="flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              {day.stats.photos} 张照片
            </span>
          )}
          {day.trail && day.trail.length > 0 && (
            <span className="flex items-center gap-1.5 text-[#CEA472]">
              <MapPin className="w-3.5 h-3.5" />
              含徒步轨迹
            </span>
          )}
        </div>
      )}

      {/* 正文 */}
      {day.body && (
        <p className="text-[#FFFFFF]/75 text-sm leading-relaxed mb-5">
          {day.body}
        </p>
      )}

      {/* 底部：进入全屏浏览 */}
      <button
        onClick={onEnterFullscreen}
        className="mt-2 inline-flex items-center gap-2 text-xs text-[#CEA472]/80
          hover:text-[#CEA472] transition-colors group/btn"
      >
        <Play className="w-3.5 h-3.5 transition-transform group-hover/btn:scale-110" />
        按天全屏浏览 →
      </button>
    </div>
  );
}
