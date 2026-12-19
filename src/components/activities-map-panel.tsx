'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import type { TripTrackData } from '@/lib/trip-gps';

const TripActivitiesMap = dynamic(
  () => import('@/components/trip-activities-map').then(mod => ({ default: mod.TripActivitiesMap })),
  { ssr: false, loading: () => <div className="absolute inset-0 bg-[#0a0a0f]" /> },
);

interface ActivityMapPoint {
  lat: number;
  lng: number;
  day: number;
}

interface ActivitiesMapPanelProps {
  points: ActivityMapPoint[];
  track?: TripTrackData | null;
  activeDay: number;
  onSelectDay: (day: number) => void;
  fallbackCenter?: [number, number];
  fitAllWhenIdle?: boolean;
  showAllTracks?: boolean;
  // 地图左上角说明（指向条目的说明文字）
  caption: ReactNode;
  // 右上角操作（如「回到全部」），需要点击所以单独放在 pointer-events 区域内
  action?: ReactNode;
  label: string;
  className?: string;
  // 高度类名（默认沿用旧的固定高度；浮层布局下传视口相关高度）
  heightClassName?: string;
  // 右侧浮层宽度：桌面端取景时为面板预留空间；0/未传表示不留
  panelWidth?: number;
}

// 活动集地图面板：复用行程页活动视图的地图实现（Leaflet + 本地瓦片 + 金色轨迹）
export function ActivitiesMapPanel({
  points,
  track,
  activeDay,
  onSelectDay,
  fallbackCenter,
  fitAllWhenIdle,
  showAllTracks,
  caption,
  action,
  label,
  className,
  heightClassName = 'h-[240px] sm:h-[300px] lg:h-[440px]',
  panelWidth = 0,
}: ActivitiesMapPanelProps) {
  // 桌面端（lg 及以上）右侧记录面板为浮层：取景避开它，轨迹不被压住
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return (
    <div
      role="group"
      aria-label={label}
      className={`relative overflow-hidden ${heightClassName} ${className ?? ''}`}
    >
      {/*
        mask 打在这一层：它包含地图所有不透明底色（加载占位、TripActivitiesMap 外壳、Leaflet 容器），
        因此上下两块会真的透明到页面背景，而不是同色盖住；中间的说明文字在 mask 之外，不受影响。
        mask 不改变命中测试，点位/轨迹点击照旧。
      */}
      <div
        className="absolute inset-0"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0, #000 96px, #000 calc(100% - 112px), transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0, #000 96px, #000 calc(100% - 112px), transparent 100%)',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
        }}
      >
        <div className="absolute inset-0 bg-[#0a0a0f]" />
        <TripActivitiesMap
          points={points}
          track={track}
          activeDay={activeDay}
          onSelectDay={onSelectDay}
          fallbackCenter={fallbackCenter}
          fitAllWhenIdle={fitAllWhenIdle}
          showAllTracks={showAllTracks}
          // 面板左上角是说明文字，给取景预留出安全区，避免轨迹被文字压住
          topInset={88}
          // 移动端底部是抽屉浮层，桌面端底部留少量余量；左右由面板按宽度决定
          bottomInsetRatio={wide ? 0.08 : 0.5}
          rightInset={wide ? panelWidth : 0}
          // 单条活动取景：四周再留 64px、最大 zoom 收到 13.5，避免轨迹贴满全屏
          fitPadding={80}
          maxFitZoom={13}
        />
      </div>

      {/*
        浮层文字区渐变压暗：只压地图、不拦鼠标（pointer-events: none）。
        桌面端左侧标题区 + 右侧记录面板区各一条横向渐变；移动端底部抽屉一条自下而上。
        渐变色与页面底色 #0a0a0f 同源，边缘不会出现色带。
      */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[54%] lg:hidden"
        style={{
          background:
            'linear-gradient(to top, rgba(10,10,15,0.93) 0%, rgba(10,10,15,0.88) 46%, rgba(10,10,15,0.55) 74%, rgba(10,10,15,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-10 hidden h-[240px] w-[52%] lg:block"
        style={{
          background:
            'linear-gradient(to right, rgba(10,10,15,0.92) 0%, rgba(10,10,15,0.7) 38%, rgba(10,10,15,0) 100%)',
          maskImage: 'linear-gradient(to bottom, #000 0, #000 55%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 0, #000 55%, transparent 100%)',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
        }}
      />
      {panelWidth > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden lg:block"
          style={{
            // 面板左缘距右缘正好 panelWidth，落在 360/580 ≈ 62% 处，此处仍保持 0.9 不透明度
            width: panelWidth + 220,
            background:
              'linear-gradient(to left, rgba(10,10,15,0.94) 0%, rgba(10,10,15,0.9) 62%, rgba(10,10,15,0) 100%)',
          }}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 px-4 pt-6 sm:px-6 sm:pt-6">
        <div
          className="min-w-0"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 18px rgba(0,0,0,0.7)' }}
        >
          {caption}
        </div>
        {action && <div className="pointer-events-auto shrink-0">{action}</div>}
      </div>
    </div>
  );
}
