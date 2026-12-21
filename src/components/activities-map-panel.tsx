'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import type { TripTrackData } from '@/lib/trip-gps';
import { MAP_OVERLAY_MAX_WIDTH } from '@/lib/layout-widths';

const TripActivitiesMap = dynamic(
  () => import('@/components/trip-activities-map').then(mod => ({ default: mod.TripActivitiesMap })),
  { ssr: false, loading: () => <div className="absolute inset-0 bg-[#0a0a0f]" /> },
);

interface ActivityMapPoint {
  lat: number;
  lng: number;
  day: number;
}

// 浮层内容（左上说明 / 右侧记录列表 / 渐变压暗层）的统一最大宽度：
// 视口更宽时左右留白并水平居中，<= 该宽度时不再居中（地图本身始终横向铺满）。
// 取自主内容宽度档，活动集文字与列表因此与其他页面的内容边界对齐。
export const ACTIVITIES_CONTENT_MAX_WIDTH = MAP_OVERLAY_MAX_WIDTH;
// 容器左右内边距（桌面端生效）：再收一道，文字与列表不贴屏幕/容器边缘；
// 与说明行的 lg:px-12（48px）必须一致，否则三块内容会错位。
export const ACTIVITIES_CONTENT_PADDING = 48;
// 右侧列表与压暗层的右缘：居中留白 + 内边距，与左上说明共用同一条内容边界
export const ACTIVITIES_PANEL_RIGHT = `calc(max(0px, (100% - ${ACTIVITIES_CONTENT_MAX_WIDTH}px) / 2) + ${ACTIVITIES_CONTENT_PADDING}px)`;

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
  // 内容居中 + 内边距后的右侧留白（像素）：取景要为「面板 + 留白」一起让位，否则轨迹会滑到列表下面
  const [gutter, setGutter] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setWide(mq.matches);
      // 与 CSS 侧一致：留白按布局宽度（不含滚动条）计算，超出最大宽度时才对半分，再加内边距
      const viewportWidth = document.documentElement.clientWidth;
      setGutter(
        mq.matches
          ? Math.max(0, (viewportWidth - ACTIVITIES_CONTENT_MAX_WIDTH) / 2) +
              ACTIVITIES_CONTENT_PADDING
          : 0,
      );
    };
    sync();
    mq.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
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
        桌面端底边淡出到页面背景；移动端列表就紧贴在地图下方（同色深底），底边再淡出会在两者之间
        露出背景照片形成亮带，所以移动端底边保持不透明，地图与列表拼成一块连续的深色区域。
      */}
      <div
        className="absolute inset-0"
        style={{
          maskImage: wide
            ? 'linear-gradient(to bottom, transparent 0, #000 96px, #000 calc(100% - 112px), transparent 100%)'
            : 'linear-gradient(to bottom, transparent 0, #000 96px, #000 100%)',
          WebkitMaskImage: wide
            ? 'linear-gradient(to bottom, transparent 0, #000 96px, #000 calc(100% - 112px), transparent 100%)'
            : 'linear-gradient(to bottom, transparent 0, #000 96px, #000 100%)',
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
          // 底部安全区：桌面端右侧是浮层、底部留少量余量；移动端列表已挪到地图下方，只留淡化边缘的余量
          bottomInsetRatio={wide ? 0.08 : 0.1}
          rightInset={wide ? panelWidth + gutter : 0}
          // 单条活动取景：四周再留 64px、最大 zoom 收到 13.5，避免轨迹贴满全屏
          fitPadding={80}
          maxFitZoom={13}
        />
      </div>

      {/*
        浮层文字区渐变压暗：只压地图、不拦鼠标（pointer-events: none）。
        桌面端左侧标题区 + 右侧记录面板区各一条横向渐变；移动端底部一条自下而上（让地图底边压到
        与列表同色的近实底，两者拼接处不出现色差），顶部再来一条自上而下（只有移动端会把说明文字
        压在地图上，桌面端已有左侧渐变）。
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
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[140px] lg:hidden"
        style={{
          background:
            'linear-gradient(to bottom, rgba(10,10,15,0.92) 0%, rgba(10,10,15,0.72) 48%, rgba(10,10,15,0) 100%)',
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
          className="pointer-events-none absolute inset-y-0 z-10 hidden lg:block"
          style={{
            // 右缘与右侧列表共用同一条内容边界：列表居中内缩时压暗层一起移动
            right: ACTIVITIES_PANEL_RIGHT,
            // 面板左缘距列表右缘正好 panelWidth，落在 360/580 ≈ 62% 处，此处仍保持 0.9 不透明度
            width: panelWidth + 220,
            background:
              'linear-gradient(to left, rgba(10,10,15,0.94) 0%, rgba(10,10,15,0.9) 62%, rgba(10,10,15,0) 100%)',
          }}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20">
        <div
          // lg:px-12（48px）必须与 ACTIVITIES_CONTENT_PADDING 一致：列表与压暗层按同一内边距对齐
          className="mx-auto flex w-full items-start justify-between gap-3 px-4 pt-6 sm:px-6 sm:pt-6 lg:px-12"
          style={{ maxWidth: ACTIVITIES_CONTENT_MAX_WIDTH }}
        >
          <div
            className="min-w-0"
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 18px rgba(0,0,0,0.7)' }}
          >
            {caption}
          </div>
          {action && <div className="pointer-events-auto shrink-0">{action}</div>}
        </div>
      </div>
    </div>
  );
}
