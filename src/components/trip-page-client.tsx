'use client';

import { Fragment, useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, Check, Loader2, Plus, Settings, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import type { TripData } from '@/lib/trips';
import { applyTripSettings, tripImageUrl, type TripCheckin, type TripHikingNote, type TripSettings } from '@/lib/trip-settings';
import type { TripGpsData, TripTrackData } from '@/lib/trip-gps';
import { findPhotoGpsPointByKey, isActivityHiddenPhoto } from '@/lib/trip-gps';
import { CONTENT_MAX_WIDTH, CONTENT_MAX_WIDTH_CLASS } from '@/lib/layout-widths';
import { prefersReducedMotion } from '@/lib/prefers-reduced-motion';
import { useMobileStage } from '@/lib/use-mobile-stage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface TripPageClientProps {
  trip: TripData;
  initialSettings?: TripSettings;
  // 由 URL ?view= 指定的初始视图（默认照片）
  initialTab?: 'photos' | 'videos' | 'activities';
}

// 活动数据（描点 + 轨迹）体积大，不随页面 RSC 下发：按行程拉一次后缓存，
// 首次点进行程页的导航不必等这些数据序列化/传输
const tripGpsCache = new Map<string, Promise<TripGpsData | null>>();
const tripTrackCache = new Map<string, Promise<TripTrackData | null>>();

// 只在成功时写缓存：失败（网络错误 / 非 2xx）不落 Map，下次进入活动页会重新请求
function loadTripGps(slug: string): Promise<TripGpsData | null> {
  const cached = tripGpsCache.get(slug);
  if (cached) return cached;
  return fetch(`/api/trips/${slug}/gps`)
    .then(res => {
      if (!res.ok) throw new Error(`gps ${res.status}`);
      return res.json() as Promise<{ gps?: TripGpsData | null }>;
    })
    .then(data => {
      const gps = data.gps ?? null;
      if (gps) tripGpsCache.set(slug, Promise.resolve(gps));
      return gps;
    });
}

function loadTripTrack(slug: string): Promise<TripTrackData | null> {
  const cached = tripTrackCache.get(slug);
  if (cached) return cached;
  return fetch(`/api/trips/${slug}/track`)
    .then(res => {
      if (!res.ok) throw new Error(`track ${res.status}`);
      return res.json() as Promise<{ track?: TripTrackData | null }>;
    })
    .then(data => {
      const track = data.track ?? null;
      if (track) tripTrackCache.set(slug, Promise.resolve(track));
      return track;
    });
}

const TripActivitiesMap = dynamic(
  () => import('@/components/trip-activities-map').then(mod => ({ default: mod.TripActivitiesMap })),
  { ssr: false, loading: () => <div className="absolute inset-0 bg-[#0a0a0f]" /> },
);

// 两个视图共用同一套轮播行为
const CAROUSEL_INTERVAL = 3600;
const MAX_VISIBLE_SLOTS = 5;

// 内容切换：照片 / 视频 / 活动
type TripTab = 'photos' | 'videos' | 'activities';

// 设置面板活动编辑的常用预设（允许自定义输入）
const SPORT_TYPES = ['徒步', '骑行', '桨板', '冲浪', '瀑降'];
const CHECKIN_CATEGORIES = ['世界遗产', '名山', '酒店', '美食'];

const TRIP_TABS: { id: TripTab; label: string }[] = [
  { id: 'photos', label: '照片' },
  { id: 'videos', label: '视频' },
  { id: 'activities', label: '活动' },
];

// 视频轮播（封面来自 B 站官方 view 接口，跨域 iframe 无法直接截帧）
type TripVideo = {
  bvid: string;
  title: string;
  short: string;
  cover: string;
};

const TRIP_VIDEOS: Record<string, TripVideo[]> = {
  '202610CSHK': [
    {
      bvid: 'BV1zaypzREPp',
      title: '麦理浩径｜最拥挤的城，却把一半留给山海',
      short: '麦理浩径',
      cover:
        'https://i2.hdslb.com/bfs/archive/41ad94b1f4822d2721b5ba1d4f6fcc383f295486.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1ZT1xzYEfF',
      title: '香港一日｜从旺角走到太平山顶看夜景',
      short: '香港一日',
      cover:
        'https://i2.hdslb.com/bfs/archive/8709ce9e9e03ed69957b697d48612891046c4ea1.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1oHn86wEHe',
      title: '一封侨批过南洋，千年潮汕在眼前',
      short: '千年潮汕',
      cover:
        'https://i2.hdslb.com/bfs/archive/d8f2b96f4375a1743c2d19092e3b7e2727902584.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV17Jx76CEJe',
      title: '去一趟潮汕，记得多带一个胃',
      short: '潮汕美食',
      cover:
        'https://i1.hdslb.com/bfs/archive/18bceafbd170285064170824278e6fe65773fc74.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1d4456NENk',
      title: '环游南澳岛，追着灯塔和海风',
      short: '南澳岛',
      cover:
        'https://i1.hdslb.com/bfs/archive/3d77121a483d0508f83a5dac2793a91c3957e284.jpg@480w_270h_1c.webp',
    },
  ],
  '202610DL': [
    {
      bvid: 'BV1waWB6uExq',
      title: '党岭三湖反穿，最难的也是最美的十公里',
      short: '党岭三湖反穿',
      cover:
        'https://i0.hdslb.com/bfs/archive/4f7b2ea29726372205603fa1df7f78e2246a2854.jpg@480w_270h_1c.webp',
    },
  ],
  '202605WN': [
    {
      bvid: 'BV1jRGb6GEgH',
      title: '【海南】琼海｜万泉河瀑降，悬在瀑布上',
      short: '琼海瀑降',
      cover:
        'https://i0.hdslb.com/bfs/archive/7fc1c49c864c442a61b71a44c44a31e3062b9173.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1397y6dEaM',
      title: '【海南】琼海万宁｜goofy but chill',
      short: 'goofy but chill',
      cover:
        'https://i1.hdslb.com/bfs/archive/b762f6eec6addb1db0a8267392ac573e661ee4a3.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1XqVa65EFd',
      title: '【海南】万宁｜追浪尖的人',
      short: '追浪尖的人',
      cover:
        'https://i2.hdslb.com/bfs/archive/1d7dbae926dadcd43f7439485a7d03fa2379f697.jpg@480w_270h_1c.webp',
    },
  ],
  '202605QDH': [
    {
      bvid: 'BV1yuJ56wEv6',
      title: '【千岛湖】Sportacation运动度假才是正经事',
      short: 'Sportcation',
      cover:
        'https://i2.hdslb.com/bfs/archive/dac5efb0e350c1d46f5d9e832b975e87ed2bff76.jpg@480w_270h_1c.webp',
    },
  ],
  '202606JEJU': [
    {
      bvid: 'BV15eJt6pE8K',
      title: '济州岛偶来小路七段｜用脚步收藏一片海',
      short: '偶来小路七段',
      cover:
        'https://i2.hdslb.com/bfs/archive/20f57ea061a3bcd224f1a323a003dd3b40883a10.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1fbH96BEpj',
      title: '骑车环牛岛，撞见一片果冻海',
      short: '骑车环牛岛',
      cover:
        'https://i0.hdslb.com/bfs/archive/ce5556ffbf3cc9a5fc318beae7a6d1e27828e498.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV1doYP6xEdr',
      title: '穿过一场雨雾，登顶济州汉拿山',
      short: '登顶汉拿山',
      cover:
        'https://i0.hdslb.com/bfs/archive/dc07be1b2d5da16819d12844692b13c3dd316c69.jpg@480w_270h_1c.webp',
    },
  ],
  '202604CS': [
    {
      bvid: 'BV1nf5B67EQn',
      title: '【长沙】时光慢行｜从马王堆走到湘江边',
      short: '时光慢行',
      cover:
        'https://i0.hdslb.com/bfs/archive/23d821ca52061edb57d41fd352a7ccb558d2b066.jpg@480w_270h_1c.webp',
    },
  ],
  '202604SX': [
    {
      bvid: 'BV1nbQPB6Es1',
      title: '【绍兴】反穿覆卮山｜4月花季这条线绝了',
      short: '反穿覆卮山',
      cover:
        'https://i0.hdslb.com/bfs/archive/e4eb613f013c369a37ebac08328c7d928c650009.jpg@480w_270h_1c.webp',
    },
  ],
  '202601DDNXSBN': [
    {
      bvid: 'BV1chrQBEE4h',
      title: '【西双版纳】新年第一野 基诺山 雨林徒步',
      short: '基诺山雨林徒步',
      cover:
        'https://i1.hdslb.com/bfs/archive/c82391bf2cad4f965d34d2af50ea2fd3a4b6226d.jpg@480w_270h_1c.webp',
    },
    {
      bvid: 'BV13MzzBZEQT',
      title: '【云南】滇东南3日快闪「云→咖→夜」',
      short: '滇东南三日',
      cover:
        'https://i2.hdslb.com/bfs/archive/668d24eee4a6720c856f212e45a64d3000f98775.jpg@480w_270h_1c.webp',
    },
  ],
};

// 背景播放：走服务端代理的原生 video，muted 可直接控制且不触发重载
function bilibiliStreamUrl(bvid: string): string {
  return `/api/bilibili-stream?bvid=${bvid}`;
}

// 应用覆盖设置，并把存储 key 转成 image proxy URL
function buildTrip(trip: TripData, settings: TripSettings): TripData {
  const merged = applyTripSettings(trip, settings);
  return {
    ...merged,
    cover: tripImageUrl(merged.cover),
    days: merged.days.map(day => ({
      ...day,
      cover: day.cover ? tripImageUrl(day.cover) : undefined,
      photos: day.photos?.map(tripImageUrl),
    })),
  };
}

// 存储 key → 展示用文件名
function photoName(key: string): string {
  return key.split('/').pop() ?? key;
}

export function TripPageClient({ trip, initialSettings, initialTab = 'photos' }: TripPageClientProps) {
  // 内容切换：照片 / 视频 / 活动
  const [tab, setTab] = useState<TripTab>(initialTab);
  // 视频层首次进入后再挂载，避免首屏就开始拉取视频流
  const [videoMounted, setVideoMounted] = useState(initialTab === 'videos');
  // 总览当前高亮/轮播到的 Day
  const [activeDay, setActiveDay] = useState(0);
  // 横幅容器的尺寸（与当前这张照片的比例无关），用来算固定的 3:2 参考画框
  const [coverStage, setCoverStage] = useState<{ cw: number; ch: number } | null>(null);
  const handleCoverBox = useCallback((box: { cw: number; ch: number } | null) => {
    setCoverStage(prev => (prev?.cw === box?.cw && prev?.ch === box?.ch ? prev : box));
  }, []);
  // 当前打开的日期视图（null = 总览）
  const [viewDay, setViewDay] = useState<number | null>(null);
  // 日期视图里保留当前（或最后一次）展示的 Day，保证退场动画期间内容不消失
  const [shownDay, setShownDay] = useState<number | null>(null);
  // 同步 ref：closeDay 里需要访问最新值但不想把 shownDay 加进 deps
  const shownDayRef = useRef<number | null>(null);
  useEffect(() => { shownDayRef.current = shownDay; }, [shownDay]);
  // Day 详情触发元素 ref：closeDay 后焦点归位
  const focusTriggerRef = useRef<HTMLElement | null>(null);
  const carouselShellRef = useRef<HTMLDivElement | null>(null);
  // 手机端「舞台带」（导航下沿 → 标题块上沿的最大 3:2 矩形）：照片 / 视频 / 活动三个视图共用。
  // 量测写在根节点上，三个视图各自从 CSS 变量取同一条带；md 以上为 null（变量清空）
  const pageRootRef = useRef<HTMLDivElement | null>(null);
  const mobileStage = useMobileStage(pageRootRef);

  // 行程设置：标题/地点/日期/主封面/每日封面
  const [settings, setSettings] = useState<TripSettings>(initialSettings ?? {});
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [activePassword, setActivePassword] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  // 手机端标题栏固定位置（不随轮播高度变化）

  // 活动数据：进入活动页时才拉取（体积大，避免拖慢从旅行集进来的导航）
  const [gps, setGps] = useState<TripGpsData | null>(null);
  const [track, setTrack] = useState<TripTrackData | null>(null);
  const [activityStatus, setActivityStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  // 重试计数：值为变化即重新触发下面的 effect
  const [activityRetry, setActivityRetry] = useState(0);
  useEffect(() => {
    if (tab !== 'activities') return;
    let cancelled = false;
    setActivityStatus('loading');
    Promise.all([loadTripGps(trip.slug), loadTripTrack(trip.slug)])
      .then(([nextGps, nextTrack]) => {
        if (cancelled) return;
        setGps(nextGps);
        setTrack(nextTrack);
        setActivityStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setActivityStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [tab, trip.slug, activityRetry]);

  // 重试：先清掉该行程的失败残留，再回到 idle 重新请求
  const retryActivities = useCallback(() => {
    tripGpsCache.delete(trip.slug);
    tripTrackCache.delete(trip.slug);
    setActivityStatus('idle');
    setActivityRetry(count => count + 1);
  }, [trip.slug]);

  const fullTrip = useMemo(() => buildTrip(trip, settings), [trip, settings]);

  // 照片总览与活动页共用同一组 Day 卡片数据
  const dayCarouselItems = useMemo<CarouselItem[]>(() => {
    const fallback = fullTrip.cover ? tripImageUrl(fullTrip.cover) : '';
    return fullTrip.days.map(day => ({
      image: day.cover || (day.photos && day.photos[0]) || fallback,
      ariaLabel: tab === 'activities'
        ? `查看 Day ${day.index} 点位`
        : `查看 Day ${day.index} 照片`,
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
  }, [fullTrip, tab]);

  // 读取已保存的设置（公开数据）
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/trips/${trip.slug}/settings`)
      .then(res => res.json())
      .then((result: { success?: boolean; settings?: TripSettings }) => {
        if (!cancelled && result.success && result.settings) setSettings(result.settings);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [trip.slug]);

  // 打开设置：先验证密码
  const openSettings = () => {
    setPassword('');
    setPasswordError('');
    setPasswordOpen(true);
  };

  const verifyPassword = () => {
    if (!password || password.length < 3) {
      setPasswordError('密码不能为空');
      return;
    }
    setActivePassword(password);
    setPassword('');
    setPasswordError('');
    setPasswordOpen(false);
    setSettingsOpen(true);
  };

  const handleSettingsSaved = useCallback((saved: TripSettings) => {
    setSettings(saved);
    setActivePassword('');
    setSettingsOpen(false);
    setSaveNotice('行程设置已保存');
  }, []);

  // 保存成功提示：短暂展示后自动消失
  useEffect(() => {
    if (!saveNotice) return;
    const timer = window.setTimeout(() => setSaveNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  // 页面锁定为单屏：禁用纵向滚动，并临时取消 scrollbar-gutter，
  // 避免预留的滚动条宽度让全屏视频左右各差一点（右侧黑边）
  useEffect(() => {
    const previousBody = document.body.style.overflow;
    const previousHtml = document.documentElement.style.overflow;
    const previousGutter = document.documentElement.style.scrollbarGutter;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'auto';
    return () => {
      document.body.style.overflow = previousBody;
      document.documentElement.style.overflow = previousHtml;
      document.documentElement.style.scrollbarGutter = previousGutter;
    };
  }, []);

  const openDay = useCallback((index: number) => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && activeEl !== document.body) focusTriggerRef.current = activeEl;
    setShownDay(index);
    setViewDay(index);
  }, []);

  const closeDay = useCallback(() => {
    const trigger = focusTriggerRef.current;
    setViewDay(null);
    requestAnimationFrame(() => {
      if (trigger && document.contains(trigger) && !trigger.closest('[inert]')) {
        trigger.focus();
      } else {
        // 兜底：先找 data-day-card="${shownDay}" 且 pointer-events 可用的卡片，
        // 找不到再退回任意可见卡片（pointer-events 不为 none）
        const shown = shownDayRef.current ?? 0;
        let card = document.querySelector<HTMLElement>(
          `button[data-day-card="${shown}"]:not([style*="pointer-events: none"])`,
        );
        if (!card) {
          card = Array.from(
            document.querySelectorAll<HTMLElement>('button[data-day-card]'),
          ).find(el => {
            const pe = el.style.pointerEvents;
            return pe !== 'none' && el.offsetParent !== null;
          }) ?? null;
        }
        card?.focus();
      }
      focusTriggerRef.current = null;
    });
  }, []);

  // 切换内容：离开照片时收起日期详情，首次进入视频时再挂载视频内容
  const changeTab = useCallback((next: TripTab) => {
    if (next === 'videos') setVideoMounted(true);
    if (next !== 'photos') setViewDay(null);
    setTab(next);
  }, []);

  // Day 轮播只在照片总览出现（活动页不再按天切换，整页一次性展示全部活动）
  const showDayCarousel = tab === 'photos' && viewDay === null;

  // 宽屏且左右留白明显时（如 1920×900 这类扁平视口），把返回按钮与标题块收进照片盒宽度内，
  // 两者共用同一条内容边界；留白很窄（1280/1440）或无留白时保持原来的满宽行为不变。
  // 边界固定取「3:2 照片在 contain 下会占的居中画框」（宽 = min(容器宽, 容器高 × 3/2)，左右对称），
  // 这样轮播切到 4:3 / 16:9 / 竖图时文字不会跟着当前照片的画框左右移动。
  const coverFrame = coverStage
    ? (() => {
        const width = Math.min(coverStage.cw, Math.round((coverStage.ch * 3) / 2));
        return { left: Math.round((coverStage.cw - width) / 2), width, cw: coverStage.cw };
      })()
    : null;
  const coverAlignStyle =
    coverFrame && coverFrame.cw - coverFrame.width >= 160
      ? { maxWidth: Math.min(CONTENT_MAX_WIDTH, coverFrame.width) }
      : undefined;

  return (
    <div
      ref={pageRootRef}
      className="fixed inset-0 z-10 h-[100dvh] w-full overflow-hidden text-white"
      // 标题块的底边距：标题块自己用它定位，手机端活动视图的条目列表也用它锚在标题下方
      // --stage-top / --stage-h：手机端三个视图共用的舞台带（md 以上不写，保持桌面原有版式）
      style={{
        ['--title-bottom' as string]: 'calc(clamp(59px, 15.6vw, 78px) * 1.7 + 84px)',
        ...(mobileStage
          ? {
              ['--stage-top' as string]: `${mobileStage.top}px`,
              ['--stage-h' as string]: `${mobileStage.height}px`,
            }
          : null),
      }}
    >
      {/* 照片层（总览背景） */}
      <div
        inert={tab !== 'photos' || viewDay !== null}
        aria-hidden={tab !== 'photos' || viewDay !== null}
        className={`trip-view-fade absolute inset-0 transition-all duration-700 ease-out ${
          tab === 'photos' ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-10'
        }`}
      >
        <OverviewBackground
          trip={fullTrip}
          activeDay={activeDay}
          hidden={viewDay !== null}
          onPhotoBox={handleCoverBox}
        />
      </div>

      {/* Day 详情层：顶层兄弟，避免祖先 inert 污染 */}
      <div
        inert={tab !== 'photos' || viewDay === null}
        aria-hidden={tab !== 'photos' || viewDay === null}
        className={`trip-view-fade absolute inset-0 transition-all duration-700 ease-out ${
          viewDay !== null ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-10'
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

      {/* 视频层：容器始终挂载，保证首次切换也有过渡动效；视频内容首次进入才挂载，不因 tab 切换卸载 */}
      <div
        inert={tab !== 'videos'}
        aria-hidden={tab !== 'videos'}
        className={`trip-view-fade absolute inset-0 transition-all duration-700 ease-out ${
          tab === 'videos' ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-10'
        }`}
      >
        {videoMounted && (
          <TripVideoView
            videos={TRIP_VIDEOS[trip.slug] ?? []}
            active={tab === 'videos'}
            coverFallback={fullTrip.cover ? tripImageUrl(fullTrip.cover) : undefined}
          />
        )}
      </div>

      {/* 活动层：真实 OSM 瓦片地图；Day 轮播由页面级共享实例渲染 */}
      <div
        inert={tab !== 'activities'}
        aria-hidden={tab !== 'activities'}
        className={`trip-view-fade absolute inset-0 bg-[#0a0a0f] transition-all duration-700 ease-out ${
          tab === 'activities' ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-10'
        }`}
      >
        {tab === 'activities' && (
          <TripActivitiesView
            slug={trip.slug}
            trip={fullTrip}
            checkins={settings.checkins}
            hikingNotes={settings.hikingNotes}
            gps={gps}
            track={track}
            status={activityStatus}
            onRetry={retryActivities}
            center={fullTrip.projection?.center}
          />
        )}
      </div>

      {/* 照片总览的 Day 轮播（活动页不按天展示，因此不再共用） */}
      <div
        ref={carouselShellRef}
        className={`trip-view-fade pointer-events-none absolute inset-x-0 bottom-0 z-20 transition-all duration-700 ease-out ${
          showDayCarousel ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'
        }`}
      >
        <div className={`trip-enter-carousel mx-auto ${CONTENT_MAX_WIDTH_CLASS} px-5 pb-10 md:px-6 md:pb-14`}>
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div className="hidden md:block md:w-[34%] md:flex-shrink-0" aria-hidden="true" />
            <div
              className={`${showDayCarousel ? 'pointer-events-auto' : 'pointer-events-none'} w-full md:w-[62%] md:flex-shrink-0`}
            >
              <TripCarousel
                items={dayCarouselItems}
                onActiveChange={setActiveDay}
                onActivate={openDay}
                enabled={showDayCarousel}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 固定顶部返回：与标题一样跨标签保持同一个 DOM */}
      <div
        className={`trip-view-fade pointer-events-none absolute inset-x-0 top-16 z-30 transition-opacity duration-700 ease-out ${
          viewDay === null ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className={`mx-auto flex ${CONTENT_MAX_WIDTH_CLASS} items-center px-5 md:px-6`} style={coverAlignStyle}>
          <Link
            href="/notes"
            aria-label="返回旅行集"
            className={`trip-enter-back -my-2.5 inline-flex items-center gap-2 py-2.5 text-sm text-white/80 transition-colors hover:text-white ${
              viewDay === null ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <ArrowLeft className="h-4 w-4" />
            返回旅行集
          </Link>
        </div>
      </div>

      {/* 固定左下：内容切换 + 标题（同一 DOM，跨标签不重挂载）。
          手机端标题位于底部轮播上方，桌面端仍固定在左下角 */}
      <div
        data-trip-title-block
        className={`trip-view-fade pointer-events-none absolute inset-x-0 z-30 bottom-[var(--title-bottom)] transition-all duration-700 ease-out md:bottom-0 ${
          viewDay === null ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
        }`}
      >
        <div
          className={`mx-auto flex ${CONTENT_MAX_WIDTH_CLASS} items-end px-5 pb-0 md:px-6 md:pb-16`}
          style={coverAlignStyle}
        >
          <div className="trip-enter-title w-full md:w-[34%] md:flex-shrink-0">
            {/* 底部渐变收窄后，靠轻微 text-shadow 兜住标题/日期在亮照片上的可读性 */}
            <div style={{ textShadow: '0 1px 3px rgba(0,0,0,0.85), 0 0 18px rgba(0,0,0,0.55)' }}>
              {fullTrip.destination && (
                <div className="mb-3 truncate text-xs uppercase tracking-[0.3em] text-white/55 md:text-sm">
                  {fullTrip.destination}
                </div>
              )}
              <h1
                className="font-serif mb-4 truncate text-4xl font-black leading-[0.95] tracking-tight text-white md:text-5xl lg:text-6xl xl:text-7xl"
              >
                {fullTrip.title}
              </h1>
              <div className="text-sm tracking-wide text-[#CEA472]/90 md:text-base">
                {fullTrip.days[0]?.date?.replace(/-/g, '.')}
                {' — '}
                {fullTrip.days[fullTrip.days.length - 1]?.date?.replace(/-/g, '.')}
              </div>
            </div>

            {/* 内容切换 + 封面设置：放在日期下方 */}
            <div data-trip-tabs className="mt-4 flex items-center gap-5 md:mt-5 md:gap-7">
              {TRIP_TABS.map(item => {
                const isActive = item.id === tab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => changeTab(item.id)}
                    aria-pressed={isActive}
                    className={`${viewDay === null ? 'pointer-events-auto' : 'pointer-events-none'} -mx-2 -my-3 inline-flex min-h-11 items-center justify-center px-2 py-3 text-sm font-medium transition-colors ${
                      isActive ? 'text-[#CEA472]' : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={openSettings}
                aria-label="行程设置"
                className={`${viewDay === null ? 'pointer-events-auto' : 'pointer-events-none'} -my-1.5 inline-flex h-11 w-11 items-center justify-center text-white/50 transition-colors hover:text-[#CEA472]`}
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 密码验证：与其他管理入口保持一致 */}
      <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md bg-[#0a0a0f] border-[#CEA472]/30 text-white sm:w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#CEA472]">
              <Settings className="h-5 w-5" />
              行程设置
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="space-y-2">
              <Label htmlFor="trip-cover-password" className="text-[#FFFFFF]/80">
                管理密码
              </Label>
              <Input
                id="trip-cover-password"
                type="password"
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  setPasswordError('');
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') verifyPassword();
                }}
                className="bg-black/40 border-[#CEA472]/30"
              />
              {passwordError && <p className="text-sm text-red-400">{passwordError}</p>}
            </div>
            <div className="flex justify-end gap-3">
              <Button
                onClick={verifyPassword}
                className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f]"
              >
                确认
              </Button>
              <Button
                variant="outline"
                onClick={() => setPasswordOpen(false)}
                className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]"
              >
                取消
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 行程设置面板 */}
      <TripSettingsDialog
        open={settingsOpen}
        onOpenChange={open => {
          setSettingsOpen(open);
          if (!open) setActivePassword('');
        }}
        trip={trip}
        settings={settings}
        password={activePassword}
        onSaved={handleSettingsSaved}
      />

      {/* 保存成功提示（面板关闭后仍可见） */}
      {saveNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-8 left-1/2 z-[80] -translate-x-1/2 border border-[#CEA472]/40 bg-[#0a0a0f]/95 px-4 py-2 text-sm text-[#CEA472] shadow-lg"
        >
          {saveNotice}
        </div>
      )}
    </div>
  );
}

// ===================== 行程设置 =====================
function TripSettingsDialog({
  open,
  onOpenChange,
  trip,
  settings,
  password,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripData;
  settings: TripSettings;
  password: string;
  onSaved: (settings: TripSettings) => void;
}) {
  const [draft, setDraft] = useState<TripSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // 空标题条目的行号（0-based），仅在保存/失焦时标记，补全后自动移除
  const [invalidTitles, setInvalidTitles] = useState<{
    sport: number[];
    checkin: number[];
  }>({ sport: [], checkin: [] });
  const noteTitleRefs = useRef<Array<HTMLInputElement | null>>([]);
  const checkinTitleRefs = useRef<Array<HTMLInputElement | null>>([]);

  const firstDay = trip.days[0];
  const lastDay = trip.days[trip.days.length - 1];
  const allPhotos = useMemo(
    () => Array.from(new Set(trip.days.flatMap(day => day.photos || []))),
    [trip.days],
  );
  // 活动条目：运动（settings.hikingNotes）+ 打卡（settings.checkins），保存后同步到活动集
  const notes = draft.hikingNotes ?? [];
  const checkins = draft.checkins ?? [];
  const tripMonth = (draft.startDate || firstDay?.date || '').slice(0, 7);
  const dayDate = (day?: number) =>
    day ? trip.days.find(item => item.index === day)?.date ?? '' : '';

  // 标题为空的行：保存时拦截，失焦时即时提示
  const setTitleInvalid = (kind: 'sport' | 'checkin', index: number, invalid: boolean) => {
    setInvalidTitles(prev => {
      const list = prev[kind];
      const exists = list.includes(index);
      if (invalid === exists) return prev;
      return {
        ...prev,
        [kind]: invalid
          ? [...list, index].sort((a, b) => a - b)
          : list.filter(item => item !== index),
      };
    });
  };

  const titleIssues = [
    ...invalidTitles.sport.map(index => ({
      key: `sport-${index}`,
      kind: 'sport' as const,
      index,
      message: `第 ${index + 1} 条（户外）标题不能为空`,
    })),
    ...invalidTitles.checkin.map(index => ({
      key: `checkin-${index}`,
      kind: 'checkin' as const,
      index,
      message: `第 ${index + 1} 条（足迹）标题不能为空`,
    })),
  ];

  // 空标题行用红色边框标记，其余保持原样式
  const titleInputClass = (invalid: boolean) =>
    invalid
      ? 'bg-black/40 border-red-500 focus-visible:border-red-500 focus-visible:ring-red-500/30'
      : 'bg-black/40 border-[#CEA472]/30';

  const updateNote = (index: number, patch: Partial<TripHikingNote>) => {
    setDraft(prev => ({
      ...prev,
      hikingNotes: (prev.hikingNotes ?? []).map((note, i) =>
        i === index ? { ...note, ...patch } : note,
      ),
    }));
  };

  // 里程/爬升留空即删除该项统计，活动上不再显示统计行
  const updateNoteMetric = (index: number, key: 'distance' | 'ascent', value: string) => {
    setDraft(prev => ({
      ...prev,
      hikingNotes: (prev.hikingNotes ?? []).map((note, i) => {
        if (i !== index) return note;
        const stats = { ...(note.stats ?? {}) };
        const text = value.trim();
        if (text) stats[key] = { value: text, unit: key === 'distance' ? 'km' : 'm' };
        else delete stats[key];
        const next = { ...note };
        if (stats.distance || stats.ascent) next.stats = stats;
        else delete next.stats;
        return next;
      }),
    }));
  };

  const addNote = () => {
    setDraft(prev => {
      const list = prev.hikingNotes ?? [];
      const used = new Set(list.map(note => note.day));
      const freeDay = trip.days.map(day => day.index).find(index => !used.has(index));
      const fallbackDay = trip.days[trip.days.length - 1]?.index ?? 1;
      return {
        ...prev,
        hikingNotes: [
          ...list,
          { day: freeDay ?? fallbackDay, kicker: '徒步', title: '' },
        ],
      };
    });
    // 行号会因增删而变化，避免提示指错条目
    setInvalidTitles(prev => ({ ...prev, sport: [] }));
  };

  const removeNote = (index: number) => {
    setDraft(prev => ({
      ...prev,
      hikingNotes: (prev.hikingNotes ?? []).filter((_, i) => i !== index),
    }));
    setInvalidTitles(prev => ({ ...prev, sport: [] }));
  };

  const updateCheckin = (index: number, patch: Partial<TripCheckin>) => {
    setDraft(prev => ({
      ...prev,
      checkins: (prev.checkins ?? []).map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));
  };

  const addCheckin = () => {
    setDraft(prev => ({
      ...prev,
      checkins: [...(prev.checkins ?? []), { category: '', title: '' }],
    }));
    setInvalidTitles(prev => ({ ...prev, checkin: [] }));
  };

  const removeCheckin = (index: number) => {
    setDraft(prev => ({
      ...prev,
      checkins: (prev.checkins ?? []).filter((_, i) => i !== index),
    }));
    setInvalidTitles(prev => ({ ...prev, checkin: [] }));
  };

  // 每次打开时以当前已保存设置作为草稿；取消即丢弃
  useEffect(() => {
    if (open) {
      setDraft(settings);
      setError('');
      setInvalidTitles({ sport: [], checkin: [] });
    }
  }, [open, settings]);

  const selectedMainCover = draft.mainCover || trip.cover || allPhotos[0] || '';

  const save = async () => {
    // 空标题条目会被服务端静默丢弃，这里先拦截：不发请求、不关闭面板
    const emptySport = notes.reduce<number[]>(
      (acc, note, index) => (!note.title.trim() ? [...acc, index] : acc),
      [],
    );
    const emptyCheckin = checkins.reduce<number[]>(
      (acc, item, index) => (!item.title.trim() ? [...acc, index] : acc),
      [],
    );
    if (emptySport.length > 0 || emptyCheckin.length > 0) {
      setInvalidTitles({ sport: emptySport, checkin: emptyCheckin });
      setError('');
      const first =
        emptySport.length > 0
          ? noteTitleRefs.current[emptySport[0]]
          : checkinTitleRefs.current[emptyCheckin[0]];
      if (first) {
        first.scrollIntoView({
          block: 'center',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
        first.focus({ preventScroll: true });
      }
      return;
    }
    setInvalidTitles({ sport: [], checkin: [] });

    const startDate = draft.startDate || firstDay?.date || '';
    const endDate = draft.endDate || lastDay?.date || '';
    if (startDate && endDate && startDate > endDate) {
      setError('结束日期不能早于开始日期');
      return;
    }
    if (new Set(notes.map(note => note.day)).size !== notes.length) {
      setError('同一天只能有一条户外记录，请调整 Day');
      return;
    }

    const payload: TripSettings = {
      ...draft,
      startDate,
      endDate,
      hikingNotes: notes.length > 0 ? notes : undefined,
      checkins: checkins.length > 0 ? checkins : undefined,
    };
    if (payload.title) payload.title = payload.title.trim();
    if (payload.location) payload.location = payload.location.trim();
    if (!payload.title) delete payload.title;
    if (!payload.location) delete payload.location;

    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/trips/${trip.slug}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: payload, password }),
      });
      const result = (await res.json()) as {
        success?: boolean;
        error?: string;
        settings?: TripSettings;
      };
      if (!res.ok || !result.success) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }
      onSaved(result.settings || payload);
    } catch (err) {
      setError((err as Error).message || '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-3xl bg-[#0a0a0f] border-[#CEA472]/30 text-white sm:w-full sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-[#CEA472]">行程设置</DialogTitle>
        </DialogHeader>

        <div className="max-h-[62vh] space-y-7 overflow-y-auto pr-1">
          {/* 基本信息 */}
          <section className="space-y-3">
            <h4 className="text-sm font-medium text-[#CEA472]">基本信息</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="trip-setting-title" className="text-xs text-white/60">
                  标题
                </Label>
                <Input
                  id="trip-setting-title"
                  value={draft.title ?? ''}
                  placeholder={trip.title}
                  maxLength={80}
                  onChange={e => setDraft(prev => ({ ...prev, title: e.target.value }))}
                  className="bg-black/40 border-[#CEA472]/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trip-setting-location" className="text-xs text-white/60">
                  地点
                </Label>
                <Input
                  id="trip-setting-location"
                  value={draft.location ?? ''}
                  placeholder={trip.destination || '例如：Shenzhen · Hong Kong'}
                  maxLength={120}
                  onChange={e => setDraft(prev => ({ ...prev, location: e.target.value }))}
                  className="bg-black/40 border-[#CEA472]/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trip-setting-start" className="text-xs text-white/60">
                  开始日期
                </Label>
                <Input
                  id="trip-setting-start"
                  type="date"
                  value={draft.startDate || firstDay?.date || ''}
                  onChange={e => setDraft(prev => ({ ...prev, startDate: e.target.value }))}
                  className="bg-black/40 border-[#CEA472]/30"
                  style={{ colorScheme: 'dark' }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="trip-setting-end" className="text-xs text-white/60">
                  结束日期
                </Label>
                <Input
                  id="trip-setting-end"
                  type="date"
                  value={draft.endDate || lastDay?.date || ''}
                  onChange={e => setDraft(prev => ({ ...prev, endDate: e.target.value }))}
                  className="bg-black/40 border-[#CEA472]/30"
                  style={{ colorScheme: 'dark' }}
                />
              </div>
            </div>
            <p className="text-xs text-white/40">
              留空则使用原始内容；日期会同步到标题区和每天卡片。
            </p>
          </section>

          {/* 主封面 */}
          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h4 className="text-sm font-medium text-[#CEA472]">主封面（首页 / 旅行集）</h4>
              <span className="text-xs text-[#CEA472]/70">左右滑动选择</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {allPhotos.map(photo => {
                const active = selectedMainCover === photo;
                return (
                  <button
                    key={photo}
                    type="button"
                    onClick={() => setDraft(prev => ({ ...prev, mainCover: photo }))}
                    aria-pressed={active}
                    aria-label="设为主封面"
                    className={`relative h-16 w-24 shrink-0 overflow-hidden transition-all ${
                      active ? 'opacity-100 ring-2 ring-[#CEA472]' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={`${tripImageUrl(photo)}?w=400`}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    {active && (
                      <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#CEA472]">
                        <Check className="h-3 w-3 text-[#0a0a0f]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 每日封面 */}
          <section className="space-y-5">
            <h4 className="text-sm font-medium text-[#CEA472]">每日封面</h4>
            {trip.days.map(day => {
              const selected =
                draft.covers?.[String(day.index)] || day.cover || day.photos?.[0] || '';
              return (
                <div key={day.index}>
                  <div className="mb-2 flex items-baseline justify-between">
                    <div className="text-sm text-white/90">
                      Day {String(day.index).padStart(2, '0')}
                      <span className="ml-2 text-xs text-white/45">{day.date.replace(/-/g, '.')}</span>
                    </div>
                    <span className="text-xs text-[#CEA472]/80">点击选择封面</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                    {day.photos?.map(photo => {
                      const active = selected === photo;
                      return (
                        <button
                          key={photo}
                          type="button"
                          onClick={() =>
                            setDraft(prev => ({
                              ...prev,
                              covers: { ...prev.covers, [String(day.index)]: photo },
                            }))
                          }
                          aria-pressed={active}
                          aria-label={`设为 Day ${day.index} 封面`}
                          className={`relative aspect-[3/2] overflow-hidden transition-all ${
                            active ? 'opacity-100 ring-2 ring-[#CEA472]' : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={`${tripImageUrl(photo)}?w=400`}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {active && (
                            <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#CEA472]">
                              <Check className="h-3 w-3 text-[#0a0a0f]" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 活动：运动（hikingNotes）+ 打卡（checkins），保存后同步到活动集 */}
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-3">
              <h4 className="text-sm font-medium text-[#CEA472]">活动</h4>
              <span className="text-xs text-white/40">保存后同步到活动集</span>
            </div>

            {/* 运动 */}
            <div className="space-y-3 border border-[#CEA472]/20 bg-black/25 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h5 className="text-sm text-white/90">户外</h5>
                  <p className="mt-0.5 text-xs text-white/40">
                    徒步 / 骑行 / 桨板 / 冲浪 / 瀑降等，按天记录；里程、爬升留空则不显示统计行。
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="添加户外"
                  onClick={addNote}
                  className="shrink-0 bg-black/40 border-[#CEA472]/30 hover:bg-[#CEA472]/20 hover:border-[#CEA472]/50"
                >
                  <Plus className="h-4 w-4 text-[#CEA472]" />
                </Button>
              </div>

              {notes.length === 0 && (
                <p className="text-xs text-white/40">暂无户外记录，点击右上角 + 添加。</p>
              )}

              {notes.map((note, noteIndex) => {
                const dayPhotos = trip.days.find(item => item.index === note.day)?.photos ?? [];
                return (
                  <div
                    key={`note-${noteIndex}`}
                    className="space-y-2.5 border border-white/10 bg-black/30 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#CEA472]/80">
                        Day {String(note.day).padStart(2, '0')}
                        {dayDate(note.day) && (
                          <span className="ml-2 text-white/40">
                            {dayDate(note.day).replace(/-/g, '.')}
                          </span>
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="删除该户外记录"
                        onClick={() => removeNote(noteIndex)}
                        className="border-red-500/30 text-red-500 hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">类型</Label>
                        <Input
                          value={note.kicker}
                          maxLength={20}
                          placeholder="徒步"
                          onChange={e => updateNote(noteIndex, { kicker: e.target.value })}
                          className="bg-black/40 border-[#CEA472]/30"
                        />
                        <PresetChips
                          options={SPORT_TYPES}
                          value={note.kicker}
                          label="常用户外类型"
                          onChange={type => updateNote(noteIndex, { kicker: type })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">
                          标题
                          <span aria-hidden="true" className="ml-0.5 text-red-500">
                            *
                          </span>
                        </Label>
                        <Input
                          ref={el => {
                            noteTitleRefs.current[noteIndex] = el;
                          }}
                          value={note.title}
                          maxLength={80}
                          placeholder="例如：麦理浩径一二段"
                          aria-invalid={invalidTitles.sport.includes(noteIndex)}
                          aria-required="true"
                          onChange={e => {
                            const title = e.target.value;
                            updateNote(noteIndex, { title });
                            if (title.trim()) setTitleInvalid('sport', noteIndex, false);
                          }}
                          onBlur={e =>
                            setTitleInvalid('sport', noteIndex, !e.target.value.trim())
                          }
                          className={titleInputClass(
                            invalidTitles.sport.includes(noteIndex),
                          )}
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">第几天</Label>
                        <DaySelect
                          days={trip.days}
                          value={note.day}
                          onChange={day => updateNote(noteIndex, { day: day ?? note.day })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">里程 km</Label>
                        <Input
                          inputMode="decimal"
                          value={note.stats?.distance?.value ?? ''}
                          placeholder="可留空"
                          onChange={e => updateNoteMetric(noteIndex, 'distance', e.target.value)}
                          className="bg-black/40 border-[#CEA472]/30"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">爬升 m</Label>
                        <Input
                          inputMode="decimal"
                          value={note.stats?.ascent?.value ?? ''}
                          placeholder="可留空"
                          onChange={e => updateNoteMetric(noteIndex, 'ascent', e.target.value)}
                          className="bg-black/40 border-[#CEA472]/30"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <Label className="text-[11px] text-white/50">关联照片</Label>
                        <span className="text-[11px] text-[#CEA472]/70">
                          {note.photo ? photoName(note.photo) : '按 Day 照片'}
                        </span>
                      </div>
                      <PhotoStrip
                        photos={dayPhotos}
                        value={note.photo}
                        onChange={photo => updateNote(noteIndex, { photo })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 打卡 */}
            <div className="space-y-3 border border-[#CEA472]/20 bg-black/25 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h5 className="text-sm text-white/90">足迹</h5>
                  <p className="mt-0.5 text-xs text-white/40">
                    自定义条目（世界遗产 / 名山 / 酒店 / 美食 等）；关联照片后取该照片 GPS 作为地图点位。
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="添加足迹"
                  onClick={addCheckin}
                  className="shrink-0 bg-black/40 border-[#CEA472]/30 hover:bg-[#CEA472]/20 hover:border-[#CEA472]/50"
                >
                  <Plus className="h-4 w-4 text-[#CEA472]" />
                </Button>
              </div>

              {checkins.length === 0 && (
                <p className="text-xs text-white/40">暂无足迹条目，点击右上角 + 添加。</p>
              )}

              {checkins.map((item, index) => {
                const derivedDate = item.date || dayDate(item.day) || tripMonth;
                return (
                  <div
                    key={`checkin-${index}`}
                    className="space-y-2.5 border border-white/10 bg-black/30 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-xs text-[#CEA472]/80">
                        {item.category || '未分类'}
                        <span className="ml-2 text-white/40">{derivedDate || '未设置日期'}</span>
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="删除该足迹"
                        onClick={() => removeCheckin(index)}
                        className="shrink-0 border-red-500/30 text-red-500 hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">分类</Label>
                        <Input
                          value={item.category}
                          maxLength={16}
                          placeholder="世界遗产 / 名山 / 酒店 / 美食"
                          onChange={e => updateCheckin(index, { category: e.target.value })}
                          className="bg-black/40 border-[#CEA472]/30"
                        />
                        <PresetChips
                          options={CHECKIN_CATEGORIES}
                          value={item.category}
                          label="常用足迹分类"
                          onChange={category => updateCheckin(index, { category })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">
                          标题
                          <span aria-hidden="true" className="ml-0.5 text-red-500">
                            *
                          </span>
                        </Label>
                        <Input
                          ref={el => {
                            checkinTitleRefs.current[index] = el;
                          }}
                          value={item.title}
                          maxLength={80}
                          placeholder="例如：开平碉楼与村落"
                          aria-invalid={invalidTitles.checkin.includes(index)}
                          aria-required="true"
                          onChange={e => {
                            const title = e.target.value;
                            updateCheckin(index, { title });
                            if (title.trim()) setTitleInvalid('checkin', index, false);
                          }}
                          onBlur={e =>
                            setTitleInvalid('checkin', index, !e.target.value.trim())
                          }
                          className={titleInputClass(
                            invalidTitles.checkin.includes(index),
                          )}
                        />
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">日期（可选）</Label>
                        <Input
                          type="date"
                          value={item.date ?? ''}
                          onChange={e => updateCheckin(index, { date: e.target.value })}
                          className="bg-black/40 border-[#CEA472]/30"
                          style={{ colorScheme: 'dark' }}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-white/50">第几天（可选）</Label>
                        <DaySelect
                          days={trip.days}
                          value={item.day}
                          allowEmpty
                          onChange={day => updateCheckin(index, { day })}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <Label className="text-[11px] text-white/50">关联照片</Label>
                        <span
                          className={`text-[11px] ${item.photo ? 'text-[#CEA472]/70' : 'text-white/35'}`}
                        >
                          {item.photo ? photoName(item.photo) : '未关联 · 地图上不显示点位'}
                        </span>
                      </div>
                      <PhotoStrip
                        photos={allPhotos}
                        value={item.photo}
                        onChange={photo => updateCheckin(index, { photo })}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] text-white/50">备注（可选）</Label>
                      <Input
                        value={item.note ?? ''}
                        maxLength={40}
                        placeholder="一行备注"
                        onChange={e => updateCheckin(index, { note: e.target.value })}
                        className="bg-black/40 border-[#CEA472]/30"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {titleIssues.length > 0 && (
          <ul role="alert" className="space-y-1 text-sm text-red-400">
            {titleIssues.map(issue => (
              <li key={issue.key}>{issue.message}</li>
            ))}
          </ul>
        )}
        {error && <p className="text-sm text-red-400">保存失败：{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button
            onClick={save}
            disabled={saving}
            className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f] disabled:opacity-60"
          >
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            保存
          </Button>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]"
          >
            取消
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===================== 设置面板活动编辑小组件 =====================
// 预设快捷键：点一下填入常用类型/分类，仍可在输入框自由填写
function PresetChips({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5 pt-0.5">
      {options.map(option => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`border px-1.5 py-0.5 text-[11px] transition-colors ${
              active
                ? 'border-[#CEA472] bg-[#CEA472]/15 text-[#CEA472]'
                : 'border-white/10 text-white/55 hover:border-[#CEA472]/40 hover:text-[#CEA472]'
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

// 关联照片选择：横向滚动缩略图，第一项为「不关联」
function PhotoStrip({
  photos,
  value,
  onChange,
  noneLabel = '不关联',
}: {
  photos: string[];
  value?: string;
  onChange: (photo: string | undefined) => void;
  noneLabel?: string;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      <button
        type="button"
        onClick={() => onChange(undefined)}
        aria-pressed={!value}
        className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 border text-[10px] transition-colors ${
          value
            ? 'border-white/10 text-white/50 hover:border-[#CEA472]/40 hover:text-[#CEA472]'
            : 'border-[#CEA472] bg-[#CEA472]/10 text-[#CEA472]'
        }`}
      >
        <X className="h-4 w-4" />
        {noneLabel}
      </button>
      {photos.map(photo => {
        const active = value === photo;
        return (
          <button
            key={photo}
            type="button"
            onClick={() => onChange(photo)}
            aria-pressed={active}
            aria-label={`关联照片 ${photoName(photo)}`}
            className={`relative h-14 w-16 shrink-0 overflow-hidden transition-all ${
              active ? 'opacity-100 ring-2 ring-[#CEA472]' : 'opacity-70 hover:opacity-100'
            }`}
          >
            <img
              src={`${tripImageUrl(photo)}?w=400`}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
            {active && (
              <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#CEA472]">
                <Check className="h-3 w-3 text-[#0a0a0f]" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Day 选择：活动必须落在某一天（决定日期与轨迹），打卡可不指定
function DaySelect({
  days,
  value,
  onChange,
  allowEmpty = false,
}: {
  days: Array<{ index: number; date: string }>;
  value?: number;
  onChange: (day: number | undefined) => void;
  allowEmpty?: boolean;
}) {
  return (
    <select
      value={value ?? ''}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : undefined)}
      className="h-9 w-full border border-[#CEA472]/30 bg-black/40 px-2 text-sm text-white outline-none focus:border-[#CEA472]"
    >
      {allowEmpty && (
        <option value="" className="bg-[#0a0a0f]">
          不指定
        </option>
      )}
      {days.map(day => (
        <option key={day.index} value={day.index} className="bg-[#0a0a0f]">
          {`Day ${String(day.index).padStart(2, '0')} · ${day.date.slice(5).replace('-', '.')}`}
        </option>
      ))}
    </select>
  );
}

// ===================== 图片尺寸 helper =====================
// 允许的尺寸档位（与 Trip 封面代理接口对齐）
const ALLOWED_WIDTHS = [400, 900, 1600] as const;
type AllowedWidth = (typeof ALLOWED_WIDTHS)[number];

/**
 * 给图片 URL 追加 ?w=<width>（或 &w=，若已有 query）。
 * 只在 src 不含 width 参数时追加；已带 w= 的地址直接返回。
 * 不调用 tripImageUrl：调用方应提前把 Supabase 裸 key 转成 /api/image/<key>。
 */
function withImageWidth(src: string, width: AllowedWidth): string {
  if (!src) return src;
  if (!ALLOWED_WIDTHS.includes(width)) {
    // 兜底：找最接近的档位
    const nearest = ALLOWED_WIDTHS.reduce((prev, cur) =>
      Math.abs(cur - width) < Math.abs(prev - width) ? cur : prev,
    );
    width = nearest;
  }
  // 已有 w= 参数 → 直接返回
  if ([/[?&]w=\d+/, /[?&]width=\d+/].some(re => re.test(src))) return src;
  const sep = src.includes('?') ? '&' : '?';
  return `${src}${sep}w=${width}`;
}

// ===================== <picture> 全屏背景组件 =====================
interface PictureBgProps {
  src: string;
  alt?: string;
  ariaHidden?: boolean;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  style?: CSSProperties;
  className?: string;
  imgRef?: Ref<HTMLImageElement>;
  onLoad?: () => void;
}

/**
 * 全屏封面统一走 <picture>：手机 900，桌面 1600。
 * 当前帧与上一帧使用同一套 URL，上一帧复用刚切换前的 1600 缓存，
 * 不会额外请求 900。浏览器不支持 <picture> 时由 img src={src1600} 兜底。
 */
function PictureBg({
  src,
  alt = '',
  ariaHidden = true,
  loading = 'lazy',
  fetchPriority = 'auto',
  style,
  className,
  imgRef,
  onLoad,
}: PictureBgProps) {
  if (!src) return null;
  const src900 = withImageWidth(src, 900);
  const src1600 = withImageWidth(src, 1600);

  const img = (
    <img
      key={src1600}
      ref={imgRef}
      src={src1600}
      onLoad={onLoad}
      alt={alt}
      aria-hidden={ariaHidden}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding="async"
      className={className}
      style={style}
    />
  );

  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={src900} />
      <source media="(min-width: 768px)" srcSet={src1600} />
      {img}
    </picture>
  );
}

// 背景图层内容：
// - 手机（<768px）：所有照片按宽度等比铺满、不裁切，空出的上下区域用同图模糊填充；
// - 桌面（≥768px）：横图按宽度铺满、纵向裁切（不留左右黑边），竖图 contain 完整显示；
// - fullPhoto：桌面端也整张完整显示（contain），两侧留白用同图放大虚化副本填充，不裁掉 3:2 封面的上下。
function PhotoLayerContent({
  src,
  loading = 'lazy',
  fetchPriority = 'auto',
  fullPhoto = false,
  onBox,
}: {
  src: string;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'auto' | 'low';
  fullPhoto?: boolean;
  onBox?: (box: { cw: number; ch: number } | null) => void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [fit, setFit] = useState<'cover' | 'contain'>('contain');
  // fit 判定完成前不挂载模糊底图：否则横图首帧会先发一次无用的 w=400 请求
  const [fitReady, setFitReady] = useState(false);
  // 桌面端标记：fullPhoto 只在桌面生效，手机端维持原来的模糊填充
  const [wide, setWide] = useState(false);
  // contain 后照片在容器里实际占的像素盒：用于把主图边缘羽化进虚化留白，消掉接缝硬边
  const [photoBox, setPhotoBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    cw: number;
    ch: number;
  } | null>(null);

  // 主图 / 虚化底各自的 decode 状态：两层都就绪才一起显示，避免「先清楚照片、后补失焦底」
  const [heroReady, setHeroReady] = useState(false);
  const [fillReady, setFillReady] = useState(false);
  const fillRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    setHeroReady(false);
    setFillReady(false);
  }, [src]);
  // 缓存命中时 onLoad 可能已经错过，用 complete 兜底再确认一次
  useEffect(() => {
    const main = imgRef.current;
    if (main?.complete && main.naturalWidth > 0) setHeroReady(true);
    const fill = fillRef.current;
    if (fill?.complete) setFillReady(true);
  }, [src, fullPhoto, wide, fit, fitReady, imgRef]);

  const syncBox = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const cw = img.clientWidth;
    const ch = img.clientHeight;
    if (!cw || !ch) return;
    const scale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);
    const next = { left: Math.round((cw - width) / 2), top: Math.round((ch - height) / 2), width, height, cw, ch };
    setPhotoBox(prev =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.height === next.height &&
      prev.cw === next.cw &&
      prev.ch === next.ch
        ? prev
        : next,
    );
  }, []);

  const syncFit = useCallback(() => {
    const compact = window.matchMedia('(max-width: 767px)').matches;
    setWide(!compact);
    if (compact) {
      setFit('contain');
      setFitReady(true);
      // 手机端同样需要照片盒：整屏大图的上下边缘羽化按它定位
      syncBox();
      return;
    }
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const landscape = img.naturalWidth >= img.naturalHeight;
    setFit(landscape ? 'cover' : 'contain');
    setFitReady(true);
    syncBox();
  }, [syncBox]);

  // 缓存命中时在绘制前就能读到 naturalWidth，避免横图先闪一帧黑边
  useLayoutEffect(() => {
    if (!window.matchMedia('(max-width: 767px)').matches) setFitReady(false);
    syncFit();
  }, [src, syncFit]);

  // 断点切换（旋转/缩放）时重新按新规则取景
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => {
      if (!mq.matches) setFitReady(false);
      syncFit();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [syncFit]);

  // 视口尺寸变化后重算照片盒（羽化位置跟着走）；ResizeObserver 兜住 100dvh 这类布局晚到的情况
  useEffect(() => {
    const onResize = () => syncBox();
    window.addEventListener('resize', onResize);
    const img = imgRef.current;
    const ro = img ? new ResizeObserver(onResize) : null;
    if (img && ro) ro.observe(img);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [syncBox, src]);

  // 把「横幅容器尺寸」上报给外层：总览的返回按钮 / 标题块据此用固定的 3:2 参考画框收内容边界。
  // 只报容器尺寸、不读照片自身比例，切图时边界不会跟着变。
  useEffect(() => {
    if (!onBox) return;
    const img = imgRef.current;
    if (!img) return;
    const isLetterbox = fullPhoto && wide;
    const cw = img.clientWidth;
    const ch = img.clientHeight;
    onBox(isLetterbox && cw > 0 && ch > 0 ? { cw, ch } : null);
  }, [onBox, fullPhoto, wide, photoBox]);

  if (!src) return null;
  // 桌面端 fullPhoto：强制 contain 完整显示；两侧空白用同图放大虚化副本填充，不露页面底色
  const letterbox = fullPhoto && wide;
  const effectiveFit = letterbox ? 'contain' : fit;
  // 主图 + 虚化底「同帧可见」：两层都 decode 完再一起淡入，避免先出清晰照片、后补失焦底
  const showFill = letterbox || (fit === 'contain' && fitReady && !letterbox);
  const layerVisible = heroReady && (!showFill || fillReady);

  // 主图边缘羽化：把照片盒左右（或上下）边缘 72px 淡出到虚化留白。
  // 不羽化时亮照片边缘与虚化底之间会出现一条竖直硬边（实测 luma 台阶 50+）。
  // 手机端（非 letterbox）同样按照片盒羽化，只用固定的 24px：露出的是同源的虚化填充层。
  let featherStyle: CSSProperties | undefined;
  if (photoBox) {
    const { left, top, width, height, cw, ch } = photoBox;
    const gutterX = (cw - width) / 2;
    const gutterY = (ch - height) / 2;
    if (letterbox && gutterX > 1) {
      // 只留很窄一条过渡消缝：0.25×留白宽，上限 40px（大视口也不把照片边缘雾化开）、下限 16px
      const f = Math.round(Math.min(Math.max(gutterX * 0.25, 16), 40));
      featherStyle = {
        maskImage: `linear-gradient(to right, transparent ${left}px, #000 ${left + f}px, #000 ${
          left + width - f
        }px, transparent ${left + width}px)`,
        WebkitMaskImage: `linear-gradient(to right, transparent ${left}px, #000 ${left + f}px, #000 ${
          left + width - f
        }px, transparent ${left + width}px)`,
      };
    } else if (gutterY > 1) {
      // 桌面 letterbox 维持按留白比例取值（上限 40px）；手机端固定 24px
      const f = letterbox ? Math.round(Math.min(Math.max(gutterY * 0.25, 16), 40)) : 24;
      featherStyle = {
        maskImage: `linear-gradient(to bottom, transparent ${top}px, #000 ${top + f}px, #000 ${
          top + height - f
        }px, transparent ${top + height}px)`,
        WebkitMaskImage: `linear-gradient(to bottom, transparent ${top}px, #000 ${top + f}px, #000 ${
          top + height - f
        }px, transparent ${top + height}px)`,
      };
    }
  }

  return (
    <>
      {/* 两层共用一个 ready 状态与同一个淡入：任何一层没 decode 完都不显示，杜绝「先图后底」 */}
      <div
        className="absolute inset-0 transition-opacity duration-200 ease-out"
        style={{ opacity: layerVisible ? 1 : 0 }}
      >
        {/* 桌面端 fullPhoto：留白用同一张照片放大 + 失焦铺满到视口边缘（不向黑渐隐、不收边），
            与主图边缘羽化衔接，读起来是照片本身的失焦延伸 */}
        {letterbox && (
          <img
            ref={fillRef}
            src={withImageWidth(src, 900)}
            alt=""
            aria-hidden
            loading="eager"
            decoding="async"
            onLoad={() => setFillReady(true)}
            onError={() => setFillReady(true)}
            className="absolute inset-0 h-full w-full scale-110 object-cover brightness-[1.1] blur-2xl"
          />
        )}
        {/* 仅 contain 且判定完成时渲染模糊填充；cover 时主图铺满，模糊底既看不见也无需请求 */}
        {!letterbox && fit === 'contain' && fitReady && (
          <img
            ref={fillRef}
            src={withImageWidth(src, 400)}
            alt=""
            aria-hidden
            loading="eager"
            decoding="async"
            onLoad={() => setFillReady(true)}
            onError={() => setFillReady(true)}
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl"
          />
        )}
        <PictureBg
          src={src}
          loading={loading}
          fetchPriority={fetchPriority}
          imgRef={imgRef}
          onLoad={() => {
            setHeroReady(true);
            syncFit();
          }}
          style={featherStyle}
          className={`absolute inset-0 h-full w-full ${effectiveFit === 'cover' ? 'object-cover' : 'object-contain'}`}
        />
      </div>
    </>
  );
}

// ===================== 照片交叉淡入 =====================
// 与 .carousel-slide 的 0.75s 横移同长同曲线：旧图淡出、新图淡入与卡片位移同时结束
const PHOTO_FADE_MS = 750;
const photoPreloadCache = new Map<string, Promise<void>>();

// 提前把图片下载并 decode 好，切图时不再等 onLoad
function preloadPhoto(src: string): Promise<void> {
  if (typeof window === 'undefined' || !src) return Promise.resolve();
  const width = window.matchMedia('(min-width: 768px)').matches ? 1600 : 900;
  const url = withImageWidth(src, width);
  let job = photoPreloadCache.get(url);
  if (!job) {
    job = new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.decode) img.decode().then(() => resolve(), () => resolve());
        else resolve();
      };
      img.onerror = () => reject(new Error(`image preload failed: ${url}`));
      img.src = url;
    });
    photoPreloadCache.set(url, job);
    job.catch(() => photoPreloadCache.delete(url));
  }
  return job;
}

// 双层交叉淡入：切换时新旧两层在同一帧启动动画，旧层 1→0、新层 0→1。
// 底层（含模糊填充）也参与淡出，不会出现「先换顶层、底层延后一拍」的错位；
// 新层首帧内联 opacity:0，动画结束前不会以整张不透明的状态出现。
function usePhotoCrossfade(src: string, duration = PHOTO_FADE_MS) {
  const [layers, setLayers] = useState<{ id: number; src: string }[]>(() => (src ? [{ id: 0, src }] : []));
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const seq = useRef(0);
  const idRef = useRef(0);
  const elRefs = useRef(new Map<number, HTMLDivElement>());

  useEffect(() => {
    if (!src) return;
    const last = layersRef.current[layersRef.current.length - 1];
    if (last && last.src === src) return;

    const mySeq = ++seq.current;
    let cancelled = false;
    (async () => {
      try {
        // 先解码再挂载：图未就绪时继续显示旧层，就绪后新层从 0 开始淡入
        await preloadPhoto(src);
      } catch {
        return;
      }
      if (cancelled || mySeq !== seq.current) return;
      setLayers(prev =>
        prev[prev.length - 1]?.src === src ? prev : [...prev, { id: ++idRef.current, src }],
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [src]);

  useLayoutEffect(() => {
    if (layers.length < 2) return;
    const incoming = layers[layers.length - 1];
    const elNew = elRefs.current.get(incoming.id);
    if (!elNew) return;
    const outgoing = layers
      .slice(0, -1)
      .map(layer => elRefs.current.get(layer.id))
      .filter(Boolean) as HTMLDivElement[];

    const animations: Animation[] = [];
    for (const el of outgoing) {
      // 从当前实际 opacity 起步，连续快速切换时也不会跳变
      const from = Number.parseFloat(getComputedStyle(el).opacity);
      el.getAnimations().forEach(a => a.cancel());
      animations.push(
        el.animate([{ opacity: Number.isFinite(from) ? from : 1 }, { opacity: 0 }], {
          duration,
          easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
          fill: 'forwards',
        }),
      );
    }
    elNew.getAnimations().forEach(a => a.cancel());
    animations.push(
      elNew.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration,
        easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
        fill: 'forwards',
      }),
    );

    let cancelled = false;
    void Promise.all(animations.map(a => a.finished.catch(() => null))).then(() => {
      if (cancelled) return;
      setLayers(prev => (prev.length > 1 ? [prev[prev.length - 1]] : prev));
    });

    return () => {
      cancelled = true;
    };
  }, [layers, duration]);

  const setLayerEl = useCallback((id: number, el: HTMLDivElement | null) => {
    if (el) elRefs.current.set(id, el);
    else elRefs.current.delete(id);
  }, []);

  return { layers, duration, setLayerEl };
}

// ===================== 共用轮播组件 =====================
interface CarouselItem {
  image: string;
  ariaLabel: string;
  label: ReactNode;
}

function TripCarousel({
  items,
  onActiveChange,
  onHoverChange,
  onOriginChange,
  onActivate,
  enabled = true,
  autoPlay = true,
  stopAutoOnInteract = false,
  focusIndex,
}: {
  items: CarouselItem[];
  onActiveChange?: (index: number) => void;
  onHoverChange?: (index: number | null) => void;
  onOriginChange?: (index: number) => void;
  onActivate?: (index: number) => void;
  enabled?: boolean;
  autoPlay?: boolean;
  stopAutoOnInteract?: boolean;
  focusIndex?: number;
}) {
  const total = items.length;
  // origin：可见组最左侧卡片在数据中的位置；自动播放时 +1，整组向左滑一格
  const [origin, setOrigin] = useState(focusIndex ?? 0);
  // hovered：鼠标悬停的可见卡片（只切换高亮/背景/圆点，不改变卡片排布）
  const [hovered, setHovered] = useState<{ slot: number; itemIndex: number } | null>(null);
  const [paused, setPaused] = useState(false);
  // 手动操作计数：点击/翻页/地图选日后重置自动轮播倒计时，避免刚操作完就被抢走
  const [autoReset, setAutoReset] = useState(0);
  // stopAutoOnInteract：首次用户交互后永久禁用自动播放，直到组件卸载/重置
  const [autoPlayKilled, setAutoPlayKilled] = useState(false);
  // 仅精细指针（桌面）使用悬停暂停/预览；触摸端只走点击
  const [canHover, setCanHover] = useState(true);
  // 记录最后一次真实指针位置：卡片因轮播位移到光标下时，浏览器会补发 mouseenter，
  // 坐标未变说明不是用户移动，忽略之，避免点击后地图被“假悬停”切走
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  // 可见槽位：桌面 5 张，移动端 3 张
  const [visibleCount, setVisibleCount] = useState(MAX_VISIBLE_SLOTS);
  // 默认高亮最左侧，悬停时临时切到悬停项
  const activeIndex = hovered ? hovered.itemIndex : ((origin % total) + total) % total;
  // 实际展示数量（数据不足时按实际数量居中）
  const shownCount = Math.min(visibleCount, total);
  const centerSlot = (shownCount - 1) / 2;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setVisibleCount(mq.matches ? MAX_VISIBLE_SLOTS : 3);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // 最左侧卡片同步给父级（全屏背景跟随）
  useEffect(() => {
    onActiveChange?.(activeIndex);
  }, [activeIndex, onActiveChange]);

  // 仅当轮播实际切换到新的一组时通知（不受悬停影响）
  useEffect(() => {
    onOriginChange?.(((origin % total) + total) % total);
  }, [origin, total, onOriginChange]);

  // 外部指定高亮 Day（地图点位/图例）时，让轮播同步跳转。
  // 取与当前 origin 最接近的等价位置，避免 origin 取模回绕造成卡片 key 变化/重新挂载
  useEffect(() => {
    if (focusIndex == null || total <= 0) return;
    setOrigin(o => {
      const next = focusIndex + total * Math.round((o - focusIndex) / total);
      return next === o ? o : next;
    });
    setAutoReset(n => n + 1);
    if (stopAutoOnInteract && !autoPlayKilled) setAutoPlayKilled(true);
  }, [focusIndex, total, stopAutoOnInteract, autoPlayKilled]);

  // reduced-motion + 页面可见性：统一暂停自动播放
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const onVis = () => setPageHidden(document.hidden);
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // 轮播停用（切换到另一视图）时清空悬停/暂停状态
  useEffect(() => {
    if (!enabled) {
      setHovered(null);
      setPaused(false);
      onHoverChange?.(null);
    }
  }, [enabled, onHoverChange]);

  // 自动播放：悬停时暂停，每次整组向左滑动一格，高亮始终停在最左侧。
  // 手动操作（autoReset）后重新开始计时，避免操作完立刻被自动轮播抢走；
  // reduced-motion 或页面隐藏时完全停止；stopAutoOnInteract 时首次交互后永久停止。
  useEffect(() => {
    if (
      !enabled ||
      !autoPlay ||
      (stopAutoOnInteract && autoPlayKilled) ||
      paused ||
      total <= 1 ||
      reducedMotion ||
      pageHidden
    )
      return;
    const timer = window.setTimeout(() => setOrigin(o => o + 1), CAROUSEL_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [enabled, autoPlay, stopAutoOnInteract, autoPlayKilled, paused, total, origin, autoReset, reducedMotion, pageHidden]);

  // 翻页：整组滑动一格，可无限前进/后退
  const step = (direction: number) => {
    if (stopAutoOnInteract && !autoPlayKilled) setAutoPlayKilled(true);
    setHovered(null);
    onHoverChange?.(null);
    setAutoReset(n => n + 1);
    setOrigin(o => o + direction);
  };

  // 左右各多渲染一张，保证下一张从边缘平滑滑入
  const slots = Array.from({ length: shownCount + 2 }, (_, idx) => idx - 1);

  return (
    <div
      className="relative w-full"
      onMouseMove={event => {
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
      }}
      onMouseEnter={() => {
        if (canHover) setPaused(true);
      }}
      onMouseLeave={() => {
        if (canHover) setPaused(false);
        setHovered(null);
        onHoverChange?.(null);
      }}
    >
      <div
        className="relative w-full"
        style={
          {
            '--card-w': 'clamp(59px, 15.6vw, 78px)',
            '--slot-gap': 'calc(var(--card-w) * 1.12)',
            height: 'calc(var(--card-w) * 1.7)',
          } as CSSProperties
        }
      >
        {slots.map(slot => {
          const virtualIndex = origin + slot;
          const itemIndex = ((virtualIndex % total) + total) % total;
          const item = items[itemIndex];
          const visible = slot >= 0 && slot < shownCount;
          // 悬停时高亮临时跟随该卡片；默认高亮最左侧（slot 0）
          const isHighlighted = hovered ? hovered.slot === slot : slot === 0;
          return (
            <button
              key={virtualIndex}
              type="button"
              data-day-card={itemIndex}
              tabIndex={visible && enabled ? 0 : -1}
              aria-hidden={!visible}
              onClick={() => {
                if (stopAutoOnInteract && !autoPlayKilled) setAutoPlayKilled(true);
                setHovered(null);
                onHoverChange?.(null);
                setAutoReset(n => n + 1);
                onActivate?.(itemIndex);
              }}
              onMouseEnter={event => {
                if (!canHover) return;
                const last = lastPointerRef.current;
                // 指针坐标未变化：轮播位移后浏览器补发的 enter，不是用户悬停
                if (last && last.x === event.clientX && last.y === event.clientY) return;
                lastPointerRef.current = { x: event.clientX, y: event.clientY };
                setHovered({ slot, itemIndex });
                onHoverChange?.(itemIndex);
              }}
              aria-label={item.ariaLabel}
              className="absolute bottom-0 left-1/2 origin-bottom overflow-hidden transition-all duration-[750ms] ease-[cubic-bezier(0.33,1,0.68,1)] motion-reduce:transition-none"
              style={{
                width: 'var(--card-w)',
                height: 'calc(var(--card-w) * 1.5)',
                transform: `translateX(calc(-50% + ${slot - centerSlot} * var(--slot-gap)))`,
                opacity: visible ? (isHighlighted ? 1 : 0.6) : 0,
                zIndex: visible ? 30 : 20,
                // 不可见的轮播（如已关闭的 Day 层）必须彻底放弃命中测试，
                // 否则会盖住上层轮播，导致返回总览后悬停/点击失效
                pointerEvents: visible && enabled ? 'auto' : 'none',
                willChange: 'transform, opacity',
              }}
            >
              {item.image && (
                <img
                  src={withImageWidth(item.image, 400)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
              <div
                className={`absolute inset-0 bg-black/40 transition-opacity duration-[750ms] ease-[cubic-bezier(0.33,1,0.68,1)] motion-reduce:transition-none ${
                  isHighlighted ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <div className="absolute inset-x-0 bottom-0 p-1.5 text-left md:p-2.5">{item.label}</div>
            </button>
          );
        })}

        {/* 选中指示：金色下划线，默认在可见组最左侧，悬停时移到悬停卡片 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 z-[35] h-[2px] bg-[#CEA472] shadow-[0_0_12px_rgba(206,164,114,0.8)] transition-transform duration-300 ease-out"
          style={{
            width: 'var(--card-w)',
            left: '50%',
            transform: `translateX(calc(-50% + ${(hovered ? hovered.slot : 0) - centerSlot} * var(--slot-gap)))`,
          }}
        />

      </div>

      {/* 底部翻页：统一使用紧凑计数与左右箭头 */}
      <div className="mt-2 flex items-center justify-center gap-4 md:mt-3">
        <button
          type="button"
          tabIndex={enabled && total > 1 ? 0 : -1}
          aria-hidden={!enabled || total <= 1}
          disabled={!enabled || total <= 1}
          aria-label="上一项"
          onClick={() => step(-1)}
          className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
        >
          ←
        </button>
        <span
          key={activeIndex}
          className="page-num-fade min-w-20 text-center text-xs tabular-nums tracking-wider text-[#CEA472]/80"
        >
          {String(activeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
        <button
          type="button"
          tabIndex={enabled && total > 1 ? 0 : -1}
          aria-hidden={!enabled || total <= 1}
          disabled={!enabled || total <= 1}
          aria-label="下一项"
          onClick={() => step(1)}
          className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
        >
          →
        </button>
      </div>
    </div>
  );
}

// ===================== 总览背景 =====================
function OverviewBackground({
  trip,
  activeDay,
  hidden,
  onPhotoBox,
}: {
  trip: TripData;
  activeDay: number;
  hidden: boolean;
  onPhotoBox?: (box: { cw: number; ch: number } | null) => void;
}) {
  const fallback = trip.cover ? tripImageUrl(trip.cover) : '';
  const currentDay = trip.days[activeDay] ?? trip.days[0];
  const currentSrc = currentDay
    ? currentDay.cover || (currentDay.photos && currentDay.photos[0]) || fallback
    : fallback;

  const { layers, setLayerEl } = usePhotoCrossfade(currentSrc);

  // 仅预取「当前天 + 前一天 + 后一天」三张（首尾循环取模），其余靠缓存命中/自然加载
  const dayWindowSources = useMemo(() => {
    const total = trip.days.length;
    if (total <= 1) return [currentSrc].filter(Boolean);
    const indices = [
      ((activeDay - 1) % total + total) % total,
      activeDay,
      ((activeDay + 1) % total + total) % total,
    ];
    const seen = new Set<number>();
    const sources: string[] = [];
    for (const idx of indices) {
      if (seen.has(idx)) continue;
      seen.add(idx);
      const day = trip.days[idx];
      const src = day
        ? day.cover || (day.photos && day.photos[0]) || fallback
        : fallback;
      if (src) sources.push(src);
    }
    return sources;
  }, [trip, fallback, activeDay, currentSrc]);

  // 首屏只依赖 usePhotoCrossfade 预取当前天（1 张 1600）；
  // 相邻天延迟 3 秒后（空闲时）再补，避免首屏并发拉多张大图。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      dayWindowSources.forEach(src => void preloadPhoto(src));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [dayWindowSources]);

  // 首屏第一张 → eager + high；其余一律 lazy + auto
  const isFirstDay = activeDay === 0;

  const maskStyle: CSSProperties = {
    maskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
    WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
  };

  return (
    <div
      className={`trip-view-fade absolute inset-0 bg-[#0a0a0f] transition-opacity duration-700 ease-out ${
        hidden ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="trip-enter-bg absolute inset-0">
        {/* 新旧两层同步交叉淡入淡出：旧层 1→0、新层 0→1，底层模糊填充一起过渡 */}
        {layers.map((layer, index) => {
          const isTop = layers.length > 1 && index === layers.length - 1;
          return (
            <div
              key={layer.id}
              ref={el => setLayerEl(layer.id, el)}
              // 手机端：照片层收进三个视图共用的舞台带（3:2 图正好铺满），blur 填充层跟着同一容器；
              // 桌面端保持满屏（fullPhoto / letterbox 逻辑不变）
              className="absolute inset-0 overflow-hidden max-md:bottom-auto max-md:top-[var(--stage-top,0px)] max-md:h-[var(--stage-h,100%)]"
              data-photo-layer={isTop ? 'top' : 'base'}
              style={{ ...maskStyle, opacity: isTop ? 0 : 1 }}
            >
              <PhotoLayerContent
                src={layer.src}
                loading={index === 0 && isFirstDay ? 'eager' : 'lazy'}
                fetchPriority={index === 0 && isFirstDay ? 'high' : 'auto'}
                // 总览横幅：3:2 封面整张完整显示（不再为了填满视口裁掉上下）
                fullPhoto
                onBox={index === 0 ? onPhotoBox : undefined}
              />
            </div>
          );
        })}
        {/* 蒙版：顶部压暗让导航清晰，底部压暗让标题可读（与视频页一致）。
            封面改成整张完整显示（contain）后不需要再盖住大半张图，
            底部这层收到 36%，只保住左下角标题/日期所在的一段。 */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/75" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/20" />
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0a0a0f]/15 via-[#0a0a0f]/8 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-[36%] bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/70 to-transparent" />
      </div>
    </div>
  );
}

// ===================== 活动（真实瓦片地图） =====================

// 运动条目与打卡条目归一后的形状：同一份列表里按日期混排
type ActivityItem = {
  key: string;
  kind: 'sport' | 'checkin';
  kicker: string;
  title: string;
  metaItems: Array<{ label?: string; value: string; unit?: string; muted?: boolean }>;
  hint?: string;
  photo?: string;
  date: string;
  day?: number;
};

function TripActivitiesView({
  slug,
  trip,
  checkins,
  hikingNotes,
  gps,
  track,
  status,
  onRetry,
  center,
}: {
  slug: string;
  trip: TripData;
  checkins?: TripCheckin[];
  hikingNotes?: TripHikingNote[];
  gps?: TripGpsData | null;
  track?: TripTrackData | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  onRetry: () => void;
  center?: [number, number];
}) {
  const points = useMemo(() => {
    // 活动页按天移除指定描点；照片页数据不动；规则见 trip-gps 的 TRIP_ACTIVITY_HIDDEN_PHOTOS
    return (gps?.days ?? []).flatMap(day =>
      day.points
        .filter(point => !isActivityHiddenPhoto(slug, day.index, point.photo))
        .map(point => ({ ...point, day: day.index })),
    );
  }, [gps, slug]);

  // 打卡条目（settings.checkins）：坐标来自关联照片的 GPS；
  // 未关联照片 / 照片无 GPS 时该条仍进列表，只是地图上不描点
  const checkinItems = useMemo(() => {
    const firstDate = (trip.days[0]?.date ?? trip.date).slice(0, 10);
    return (checkins ?? []).map((item, index) => {
      const linked = findPhotoGpsPointByKey(gps, item.photo);
      const day = item.day ? trip.days.find(entry => entry.index === item.day) : undefined;
      // 日期优先级与活动集一致：显式日期 → 第几天对应日期 → 行程首日所在月份
      const displayDate = item.date || (day ? day.date.slice(0, 10) : firstDate.slice(0, 7));
      return {
        key: `checkin-${index}`,
        kind: 'checkin' as const,
        kicker: item.category,
        title: item.title,
        metaItems: [
          { label: '日期', value: displayDate.replace(/-/g, '.') },
          ...(item.note ? [{ value: item.note, muted: true }] : []),
        ],
        // 没有坐标时给出说明；GPS 还没就绪时不提示，避免误报
        hint:
          status === 'ready' && !linked
            ? item.photo
              ? '关联照片无坐标 · 地图上不显示点位'
              : '未关联照片 · 地图上不显示点位'
            : undefined,
        // 存原始串（可能是 YYYY-MM），排序时才补成 10 位
        date: displayDate,
        photo: item.photo,
        poi: linked
          ? {
              key: `checkin-${index}`,
              lat: linked.lat,
              lng: linked.lng,
              day: linked.day ?? item.day ?? 1,
            }
          : null,
      };
    });
  }, [checkins, gps, status, trip]);

  // 运动条目（settings.hikingNotes）：与打卡同一套文字块，选定照片（note.photo）作为左侧 3:2 图
  const sportItems = useMemo<ActivityItem[]>(() => {
    return (hikingNotes ?? []).map((note, index) => {
      // 统计项按配置渲染：未配置里程/爬升时不出现统计行，也不留空行（与原来徒步说明卡一致）
      const stats: Array<{ label: string; value: string; unit?: string }> = [];
      if (note.stats?.distance) {
        stats.push({ label: '里程', value: note.stats.distance.value, unit: note.stats.distance.unit });
      }
      if (note.stats?.ascent) {
        stats.push({ label: '爬升', value: note.stats.ascent.value, unit: note.stats.ascent.unit });
      }
      return {
        key: `sport-${note.day}-${index}`,
        kind: 'sport' as const,
        kicker: note.kicker,
        title: note.title,
        metaItems: stats,
        photo: note.photo,
        // 按天取行程日期用于混排；行程里没有这一天时排到末尾
        date: trip.days.find(entry => entry.index === note.day)?.date.slice(0, 10) ?? '',
        day: note.day,
      };
    });
  }, [hikingNotes, trip.days]);

  // 运动 + 打卡按日期混排成一份列表：升序；同日运动在前；没有日期的排末尾（稳定排序保留原相对顺序）
  const activityItems = useMemo<ActivityItem[]>(() => {
    // 打卡日期可能只到月份（YYYY-MM），排序时补成 YYYY-MM-01；空值仍按空值处理
    const sortKey = (d: string) => (d.length === 7 ? `${d}-01` : d);
    return [...sportItems, ...checkinItems].sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      const dateA = sortKey(a.date);
      const dateB = sortKey(b.date);
      if (dateA !== dateB) return dateA < dateB ? -1 : 1;
      if (a.kind !== b.kind) return a.kind === 'sport' ? -1 : 1;
      return 0;
    });
  }, [sportItems, checkinItems]);

  const pois = useMemo(
    () => checkinItems.flatMap(item => (item.poi ? [item.poi] : [])),
    [checkinItems],
  );

  // 整页一次性展示：列表只有一个「选中项」，选中运动条目聚焦该天轨迹/点位，选中打卡聚焦该点位
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // 聚焦的天（0 = 不聚焦任何一天，取景覆盖全部点位与轨迹）；
  // 选中打卡时不改这里，避免按天取景与点位飞行互相抢镜
  const [focusDay, setFocusDay] = useState(0);
  // 条目按序号的 key 会随增删变化，条数变化时清掉选中，避免高亮落到别的条目上
  const itemCount = (checkins?.length ?? 0) + (hikingNotes?.length ?? 0);
  useEffect(() => {
    setSelectedKey(null);
    setFocusDay(0);
  }, [itemCount]);

  const selectedPoiKey =
    selectedKey && checkinItems.some(item => item.key === selectedKey && item.poi)
      ? selectedKey
      : null;

  // 选中条目时只高亮它自己关联的那张照片点位；没有关联照片则一个都不点亮。
  // 打卡条目只点该打卡点，所以照片散点一个都不亮。
  // null = 没有选中任何条目（总览态，按 Day 高亮的既有口径）
  const activePhotos = useMemo<string[] | null>(() => {
    if (!selectedKey) return null;
    const item = activityItems.find(entry => entry.key === selectedKey);
    if (!item || item.kind !== 'sport') return [];
    return item.photo ? [item.photo] : [];
  }, [selectedKey, activityItems]);

  // 运动 + 打卡合并成左上角的一份条目列表（按日期混排，不再按天分组）
  const hasItems = activityItems.length > 0;

  // 移动端版式：导航 → 地图可视带 → 切换条（标题块）→ 两列条目网格，四段自上而下互不重叠。
  // 地图带就是照片 / 视频视图共用的那条舞台带（useMobileStage）：导航下沿 → 标题块上沿之间
  // 能放下的最大 3:2 矩形，贴标题块上沿；条目网格锚在切换条下沿 +12px。
  // 量测完成前（listBox 为 null）列表整块不渲染，避免首帧先出现在视口顶部再跳位
  const rootRef = useRef<HTMLDivElement>(null);
  // 列表与切换条、视口底之间的间距
  const LIST_GAP = 12;
  // null = 还没在客户端量过：SSR 阶段整块不渲染，避免服务端 HTML 里列表先落在视口顶部
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  // 舞台带：与照片 / 视频视图同一条，量测口径在 useMobileStage 里
  const stage = useMobileStage(rootRef, [hasItems]);
  const [listBox, setListBox] = useState<{ listTop: number; listMaxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const measure = () => {
      const root = rootRef.current;
      // 切换条（照片/视频/活动）下沿：列表从这里往下 12px 开始
      const tabs = document.querySelector<HTMLElement>('[data-trip-tabs]');
      const titleBlock = document.querySelector<HTMLElement>('[data-trip-title-block]');
      const mobile = mq.matches;
      setIsMobile(mobile);
      if (!mobile || !root || !tabs || !titleBlock) {
        setListBox(null);
        return;
      }
      const ch = Math.round(root.getBoundingClientRect().height);
      if (!ch) {
        setListBox(null);
        return;
      }
      // 全部用 offset / computed style 口径：标题块有 700ms 的过渡，第一次量测往往正跑在
      // 过渡中途，用 rect 会把切换条底量成 617、导航底量成 4 这种中间值，之后 ResizeObserver
      // 只跟尺寸、锚点就再也回不来
      // 标题块下沿（视口坐标）= 视口高 − bottom 常量；块内切换条底到块底的距离与过渡无关
      const varBottom = parseFloat(getComputedStyle(titleBlock).bottom) || 0;
      let tabsBottomInBlock = 0;
      for (let n: HTMLElement | null = tabs; n && n !== titleBlock; n = n.offsetParent as HTMLElement | null) {
        tabsBottomInBlock += n.offsetTop;
      }
      tabsBottomInBlock += tabs.offsetHeight;
      const blockH = titleBlock.offsetHeight;
      const tabsBottom = ch - varBottom - (blockH - tabsBottomInBlock);
      const listTop = Math.round(tabsBottom + LIST_GAP);
      const listMaxHeight = Math.max(96, ch - listTop - 16);
      setListBox(prev =>
        prev && prev.listTop === listTop && prev.listMaxHeight === listMaxHeight
          ? prev
          : { listTop, listMaxHeight },
      );
    };
    measure();
    // 字体加载完成后行高会变，重新量一次（ResizeObserver 只跟踪尺寸，跟踪不到纯位移）
    void document.fonts?.ready.then(measure);
    // 标题块的过渡结束（transform / bottom 变化）再兜一次底
    const titleBlockEl = document.querySelector<HTMLElement>('[data-trip-title-block]');
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.propertyName.includes('transform') || event.propertyName.includes('bottom')) measure();
    };
    titleBlockEl?.addEventListener('transitionend', onTransitionEnd as EventListener);
    const observer = new ResizeObserver(measure);
    if (rootRef.current) observer.observe(rootRef.current);
    if (titleBlockEl) observer.observe(titleBlockEl);
    const tabs = document.querySelector('[data-trip-tabs]');
    if (tabs) observer.observe(tabs);
    mq.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      titleBlockEl?.removeEventListener('transitionend', onTransitionEnd as EventListener);
      mq.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
    };
  }, [hasItems]);

  return (
    <div ref={rootRef} className="absolute inset-0 overflow-hidden">
      <TripActivitiesMap
        points={points}
        pois={pois}
        activePoiKey={selectedPoiKey}
        onSelectPoi={setSelectedKey}
        track={track}
        activeDay={focusDay}
        activePhotos={activePhotos}
        // 全部轨迹常显；未选中时按全部点位与轨迹一次取景，选中运动条目后飞到该天范围
        showAllTracks
        fitAllWhenIdle
        fallbackCenter={center ? [center[1], center[0]] : undefined}
        // 左上角条目列表会占用一块区域：取景时为它留出顶部安全区
        noteArea={hasItems}
        // 移动端：地图画在「导航下沿 → 标题块上沿」那块 3:2 舞台带内（三个视图同一条），
        // 取景安全区也按这条带子算（上下各再让 16px，轨迹不贴边）
        clipTop={stage ? stage.top : undefined}
        clipBottom={stage ? stage.containerHeight - stage.top - stage.height : undefined}
        topInset={stage ? stage.top + 16 : undefined}
        bottomInset={stage ? stage.containerHeight - stage.top - stage.height + 16 : undefined}
      />

      {/* 活动数据加载失败：一行提示 + 重试，重试会先清掉失败缓存再重新请求 */}
      {status === 'error' && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-20 -translate-y-1/2">
          <div className={`mx-auto flex justify-center ${CONTENT_MAX_WIDTH_CLASS} px-5 md:px-6`}>
            <div className="pointer-events-auto flex items-center gap-3 rounded-md border border-[#CEA472]/30 bg-black/60 px-4 py-2 backdrop-blur-sm">
              <span className="text-sm text-white/85">活动数据加载失败，请重试</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]"
              >
                重试
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 活动条目：运动（settings.hikingNotes）+ 打卡（settings.checkins）。
          手机端是标题块下方的一列竖排条目，上下沿都由 CSS 锚定（标题块下沿 +12 → 视口底 -16），
          内部纵向滚动、不覆盖标题块；md 以上仍是左上一列文字块，两套版式共用同一份条目与选中态。
          整趟行程的所有条目同一页列出（不按天分组），只有选中的条目有选中态：
          点运动条目聚焦该天轨迹与点位，点打卡条目飞到该点位 */}
      {hasItems && isMobile !== null && (!isMobile || (listBox && stage)) && (
        <div
          data-hiking-note
          className="pointer-events-none absolute inset-x-0 z-10 md:bottom-auto md:top-28"
          style={{
            top: listBox ? `${listBox.listTop}px` : undefined,
          }}
        >
          <div className={`mx-auto ${CONTENT_MAX_WIDTH_CLASS} px-5 md:px-6`}>
            <div data-hiking-note-content className="relative w-full md:w-[34%]">
              {/* 条目区垫底：深色半透明 + 很轻的模糊，把文字与地图分开。
                  绝对定位且不参与布局，内边距/条目排版/卡片高度与滚动都由内部容器自己负责 */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-[-4px] left-[4%] right-[4%] bg-[linear-gradient(to_right,rgba(10,10,15,0.72)_0%,rgba(10,10,15,0.58)_55%,rgba(10,10,15,0.34)_85%,rgba(10,10,15,0)_100%)] [mask-image:linear-gradient(to_bottom,transparent_0%,black_12%,black_88%,transparent_100%)]"
              />
              <div
                role="group"
                aria-label="活动条目"
                className="pointer-events-auto relative grid grid-cols-2 gap-2 overflow-y-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-0 md:block md:max-h-[46svh] md:space-y-1.5 md:overflow-y-auto md:pb-0 md:pl-0 md:pr-1 md:[scrollbar-width:thin] md:[scrollbar-color:rgba(206,164,114,0.45)_transparent] md:[&::-webkit-scrollbar]:w-1 md:[&::-webkit-scrollbar-thumb]:rounded-full md:[&::-webkit-scrollbar-thumb]:bg-[#CEA472]/40 md:[&::-webkit-scrollbar-track]:bg-transparent"
                style={{ maxHeight: listBox ? `${listBox.listMaxHeight}px` : undefined }}
              >
                {activityItems.map((item, index) => (
                  <ActivityRowItem
                    key={item.key}
                    index={index}
                    kicker={item.kicker}
                    title={item.title}
                    metaItems={item.metaItems}
                    hint={item.hint}
                    photo={item.photo}
                    active={item.key === selectedKey}
                    onClick={() => {
                      // 再点一次取消选中，回到总览态
                      if (item.key === selectedKey) {
                        setSelectedKey(null);
                        // 运动条目退出时清掉聚焦的 Day，避免留下半选中态
                        if (item.kind === 'sport') setFocusDay(0);
                        return;
                      }
                      setSelectedKey(item.key);
                      // 运动条目：只把地图飞到该天的点位与轨迹，不切换任何「当前天」；
                      // 打卡条目：只飞到该点位，清掉运动条目留下的 Day，避免顺带点亮当天其它照片散点
                      setFocusDay(item.kind === 'sport' ? (item.day ?? 0) : 0);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 活动条目：运动与打卡共用，文字块沿用原来徒步说明卡的排版（金色 kicker / 白色标题 / 统计行），
// 左侧配一张 3:2 的选定照片，没配图时不显示图片、文字块照原样排版
function ActivityRowItem({
  index,
  kicker,
  title,
  metaItems,
  hint,
  photo,
  active,
  onClick,
}: {
  index: number;
  kicker: string;
  title: string;
  metaItems: Array<{ label?: string; value: string; unit?: string; muted?: boolean }>;
  hint?: string;
  photo?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="photo-card relative w-full shrink-0 md:w-auto"
      style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
    >
      {/* 当前条目：细金色竖线标记，保持文字块本来的样子，不额外包一层卡片 */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-1.5 left-0 top-1.5 z-10 w-[2px] rounded-full bg-[#CEA472] transition-opacity duration-200 ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <button
        type="button"
        aria-pressed={active}
        title={title}
        onClick={onClick}
        className={`group flex h-16 w-full items-center gap-2 overflow-hidden rounded-md p-1 text-left transition-[background-color,color,box-shadow] duration-300 md:h-auto md:items-start md:gap-3 md:overflow-visible md:px-1.5 md:py-1.5 ${
          active
            ? 'bg-black/20 shadow-[inset_0_0_0_1px_rgba(206,164,114,0.55)]'
            : 'bg-black/10 hover:bg-black/20 md:bg-transparent'
        }`}
      >
        {/* 选定照片：手机端 56×56 方形（object-cover，不变形）；md 以上恢复 3:2、按卡片高度自适应 */}
        {photo && (
          <span className="relative block h-14 w-14 shrink-0 overflow-hidden bg-black/40 ring-1 ring-white/10 md:h-[84px] md:w-auto md:[aspect-ratio:3/2]">
            <img
              src={`${tripImageUrl(photo)}?w=400`}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          </span>
        )}
        <span
          className="min-w-0 flex-1"
          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 20px rgba(0,0,0,0.65)' }}
        >
          <span className="block truncate text-[11px] uppercase tracking-[0.14em] text-[#CEA472] md:text-sm md:tracking-[0.22em]">
            {kicker}
          </span>
          <span className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug text-white md:mt-1 md:line-clamp-1 md:text-xl">
            {title}
          </span>
          {metaItems.length > 0 && (
            <span className="mt-2.5 hidden items-center gap-2.5 text-sm text-white/80 md:flex">
              {metaItems.map((item, metaIndex) => (
                <Fragment key={`${item.label ?? 'meta'}-${metaIndex}`}>
                  {metaIndex > 0 && (
                    <span className="h-3.5 w-px flex-none bg-white/25" aria-hidden="true" />
                  )}
                  {item.muted ? (
                    <span className="min-w-0 truncate text-white/70">{item.value}</span>
                  ) : (
                    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                      {item.label && <span className="text-white/70">{item.label}</span>}
                      <span className="font-semibold tabular-nums text-white">{item.value}</span>
                      {item.unit && <span className="text-white/75">{item.unit}</span>}
                    </span>
                  )}
                </Fragment>
              ))}
            </span>
          )}
          {hint && <span className="mt-1 hidden truncate text-sm text-white/50 md:block">{hint}</span>}
        </span>
      </button>
    </div>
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
  // 仅在点击/点按缩略图时更新，用于把轮播真正切到该张（悬停预览不改变轮播位置）
  const [pickedPhoto, setPickedPhoto] = useState(0);

  // 背景跟随当前轮播照片切换：双层交叉淡入，按需预取当前附近窗口
  const fallback = trip.cover ? tripImageUrl(trip.cover) : '';
  const currentPhoto = photos[activePhoto] || fallback;
  const { layers, setLayerEl } = usePhotoCrossfade(currentPhoto);

  // 滑动窗口预取：activePhoto 前后各 1 张（共 3 张，首尾循环取模）
  useEffect(() => {
    if (photos.length <= 1) return;
    const total = photos.length;
    const windowIndices = [
      ((activePhoto - 1) % total + total) % total,
      activePhoto,
      ((activePhoto + 1) % total + total) % total,
    ];
    for (const idx of windowIndices) {
      const src = photos[idx];
      if (src) void preloadPhoto(src);
    }
    // photos 变化（Day 切换）或 activePhoto 变化时触发，仅此而已 —— 不遍历全部
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhoto, photos.length]);

  // 空闲预取：页面挂载 3s 后，用 requestIdleCallback（无则 setTimeout）
  // 把当天剩余照片按 900 宽度逐张预热，每次仅一张、上一张完成再取下一张
  useEffect(() => {
    if (photos.length === 0) return;
    let cancelled = false;
    let idleHandle: number | undefined;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let seq = 0;

    const allIndices = photos.map((_, i) => i);

    const preloadIdle = () => {
      let remaining: number[] = [];
      const tryNext = async () => {
        if (cancelled) return;
        // 每次调度时重新筛一遍：已在窗口预取缓存中的跳过
        const width = 900 as const; // 空闲预取统一用 900，减轻带宽
        while (remaining.length > 0 && !cancelled) {
          const idx = remaining.shift()!;
          const src = photos[idx];
          if (!src) continue;
          const url = withImageWidth(src, width);
          // 已在缓存 → 跳过
          if (photoPreloadCache.has(url)) continue;
          // 900 预热走独立 Image，不复用 preloadPhoto（它会按视窗选 1600/900）
          await new Promise<void>(resolve => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = url;
          });
          // 控制节奏：每张之间留出间隔，把当天剩余照片摊到更长时间里慢慢预热，
          // 避免进入 Day 后 10 秒内就把整天照片全部拉完（挤占当前图带宽）
          await new Promise<void>(r => setTimeout(r, 800));
        }
      };

      // 首帧先 try 一张，后续交给 idle callback
      remaining = allIndices.slice();
      void tryNext();
    };

    const start = () => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === 'function') {
        idleHandle = window.requestIdleCallback(preloadIdle, { timeout: 60000 });
      } else {
        timeoutHandle = setTimeout(preloadIdle, 0);
      }
    };

    const bootDelay = setTimeout(start, 3000);

    return () => {
      cancelled = true;
      clearTimeout(bootDelay);
      if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle);
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      seq++;
    };
    // photos 变化（Day 切换） → 重置空闲预取
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos]);

  const items: CarouselItem[] = photos.map((src, i) => ({
    image: src,
    ariaLabel: `查看第 ${i + 1} 张照片`,
    label: (
      <div className="text-[8px] uppercase tracking-wider text-[#CEA472] md:text-[10px]">
        <span key={i} className="page-num-fade">
          {String(i + 1).padStart(2, '0')}
        </span>
        <span className="ml-1 text-white/40">/ {String(photos.length).padStart(2, '0')}</span>
      </div>
    ),
  }));

  // 手机端照片层与总览共用同一条舞台带（--stage-top / --stage-h），切到 Day 详情时
  // 照片盒不上下错位；md 以上仍保持原来的满屏居中
  const maskWrap =
    'pointer-events-none absolute inset-0 w-full overflow-hidden max-md:bottom-auto max-md:top-[var(--stage-top,0px)] max-md:h-[var(--stage-h,100%)]';
  const maskStyle: CSSProperties = {
    maskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
    WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0a0a0f]">
      {/* 背景：新旧两层同帧交叉淡入淡出，横图铺满宽度、竖图完整显示 */}
      {layers.map((layer, index) => {
        const isTop = layers.length > 1 && index === layers.length - 1;
        return (
          <div
            key={layer.id}
            ref={el => setLayerEl(layer.id, el)}
            className={maskWrap}
            data-photo-layer={isTop ? 'top' : 'base'}
            style={{ ...maskStyle, opacity: isTop ? 0 : 1 }}
          >
            <PhotoLayerContent
              src={layer.src}
              loading={isTop ? 'eager' : 'lazy'}
              fetchPriority="auto"
              fullPhoto
            />
          </div>
        );
      })}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/75" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/20" />
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0a0a0f]/15 via-[#0a0a0f]/8 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/70 to-transparent" />

      {/* 顶部：返回 */}
      <div className="absolute inset-x-0 top-16 z-30 md:top-20">
        <div className={`mx-auto flex ${CONTENT_MAX_WIDTH_CLASS} items-center px-5 md:px-6`}>
          <button
            type="button"
            onClick={onBack}
            className="-my-2.5 inline-flex items-center gap-2 py-2.5 text-sm text-white/80 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            返回行程
          </button>
        </div>
      </div>

      {/* 底部：左侧 Day 信息 + 右侧照片轮播（与总览布局一致） */}
      <div className="absolute inset-x-0 bottom-0 z-20">
        <div className={`mx-auto ${CONTENT_MAX_WIDTH_CLASS} px-5 pb-10 md:px-6 md:pb-14`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            {/* Day 信息：手机端与总览标题使用同一固定位置规则，桌面端保持原布局 */}
            <div
              className="pointer-events-none absolute inset-x-0 z-40 px-5 md:pointer-events-auto md:static md:z-auto md:w-[34%] md:flex-shrink-0 md:px-0"
              style={{ bottom: 'calc(clamp(59px, 15.6vw, 78px) * 1.7 + 84px)' }}
            >
              <div
                className="font-serif mb-4 whitespace-nowrap text-4xl font-black leading-[0.95] tracking-tight text-white md:text-5xl lg:text-6xl xl:text-7xl"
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
                onActivate={setPickedPhoto}
                focusIndex={pickedPhoto}
                enabled={active}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===================== 内容切换 =====================
// ===================== 视频详情 =====================
function TripVideoView({
  videos,
  active = true,
  coverFallback,
}: {
  videos: TripVideo[];
  active?: boolean;
  coverFallback?: string;
}) {
  const [origin, setOrigin] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const total = videos.length;
  // 当前视频 = 轮播最前一张（与照片 Day 卡一致：整组居中、高亮最前、单张步进）
  const activeIndex = total > 0 ? ((origin % total) + total) % total : 0;
  const current = videos[activeIndex];

  // 卡片尺寸固定按一屏容量等分：桌面 5 张、手机 3 张，不随视频条数变化
  const [visible, setVisible] = useState(5);
  const stripRef = useRef<HTMLDivElement>(null);
  const [stripWidth, setStripWidth] = useState(0);
  const shownCount = Math.min(visible, total);
  const gap = visible === 3 ? 12 : 16;
  const cardWidth = stripWidth > 0 ? (stripWidth - gap * (visible - 1)) / visible : 0;
  const cardHeight = cardWidth * (9 / 16);
  const centerSlot = (shownCount - 1) / 2;

  // 轮播条宽度：断点/窗口变化时重新量，卡片按可见数量等分
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const measure = () => setStripWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setVisible(mq.matches ? 5 : 3);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // 手动轮播：左右箭头 / 方向键，单张步进，origin 不取模，首尾自然循环
  const step = (direction: number) => {
    setOrigin(o => o + direction);
  };

  // 视频页支持 ← → 方向键切换（仅当前 tab 激活时生效）
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setOrigin(o => o - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setOrigin(o => o + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  // 仅切换视频时清除上一轮失败标记（不随 tab 切换清）
  useEffect(() => { setVideoError(false); }, [activeIndex]);

  // 切换声音：只更新 muted
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !soundOn;
  }, [soundOn]);

  // 可见性变化：暂停 / 恢复播放 / 保留失败提示
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!active) { video.pause(); return; }
    if (video.error) { setVideoError(true); return; }
    if (video.paused) void video.play().catch(() => {});
  }, [active, activeIndex]);

  const handleRetry = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setVideoError(false);
    video.load();
    void video.play().catch(() => {});
  }, []);

  // 缩略图 onError 回退：先尝试同源 trip 封面，再失败才显示黑金占位
  const handleCoverError = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      if (img.dataset.fallbackShown) {
        // 二次失败：fallback 也挂了，落到 COVER 占位。只插一次，避免反复 onError 叠加
        if (!img.dataset.placeholderInserted) {
          img.dataset.placeholderInserted = '1';
          img.style.display = 'none';
          const parent = img.parentElement;
          if (!parent) return;
          if (!parent.querySelector('[data-cover-placeholder]')) {
            const placeholder = document.createElement('div');
            placeholder.setAttribute('data-cover-placeholder', '1');
            placeholder.className =
              'absolute inset-0 flex items-center justify-center bg-[#0a0a0f] text-[10px] tracking-wider text-[#CEA472]/60';
            placeholder.textContent = 'COVER';
            parent.appendChild(placeholder);
          }
        }
        return;
      }
      // 第一次失败：尝试同源 trip 封面备用，标记已尝试过 fallback
      img.dataset.fallbackShown = '1';
      if (coverFallback && img.src !== coverFallback) {
        img.src = coverFallback;
        return;
      }
      // 没有 fallback 或 fallback 就是当前 src → 直接占位
      img.style.display = 'none';
      const parent = img.parentElement;
      if (!parent) return;
      if (!parent.querySelector('[data-cover-placeholder]')) {
        const placeholder = document.createElement('div');
        placeholder.setAttribute('data-cover-placeholder', '1');
        placeholder.className =
          'absolute inset-0 flex items-center justify-center bg-[#0a0a0f] text-[10px] tracking-wider text-[#CEA472]/60';
        placeholder.textContent = 'COVER';
        parent.appendChild(placeholder);
      }
    },
    [coverFallback],
  );

  // 卡片在轮播条中的位置：slot 0 为当前项，整组居中，单张步进
  const renderVideoCard = (item: TripVideo, itemIndex: number, slot: number) => {
    const isVisibleSlot = slot >= 0 && slot < shownCount;
    const isActive = slot === 0;
    return (
      <button
        key={origin + slot}
        type="button"
        data-video-index={itemIndex}
        data-slot={slot}
        onClick={() => {
          setOrigin(o => o + slot);
        }}
        aria-label={`播放 ${item.title}`}
        aria-pressed={isActive}
        aria-hidden={!isVisibleSlot}
        tabIndex={isVisibleSlot ? 0 : -1}
        className={`group absolute top-0 overflow-hidden transition-all duration-[750ms] ease-[cubic-bezier(0.33,1,0.68,1)] motion-reduce:transition-none ${
          isActive ? 'shadow-[0_18px_45px_-12px_rgba(206,164,114,0.55)]' : ''
        }`}
        style={{
          width: cardWidth || undefined,
          height: cardHeight || undefined,
          left:
            stripWidth > 0
              ? stripWidth / 2 + (slot - centerSlot) * (cardWidth + gap) - cardWidth / 2
              : 0,
          opacity: isVisibleSlot ? (isActive ? 1 : 0.6) : 0,
          zIndex: isVisibleSlot ? 30 : 20,
          pointerEvents: isVisibleSlot && cardWidth > 0 ? 'auto' : 'none',
        }}
      >
        <div className="relative h-full w-full overflow-hidden bg-[#0a0a0f]">
          <img
            src={item.cover}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={handleCoverError}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-2 text-left md:p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[#CEA472] md:text-[11px]">
              VIDEO {String(itemIndex + 1).padStart(2, '0')}
            </div>
            <div className="truncate text-[10px] text-white/80 md:text-[11px]">
              {item.short}
            </div>
          </div>
        </div>
        {/* 选中指示：与照片卡片同款的金色下划线 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[2px] bg-[#CEA472] shadow-[0_0_12px_rgba(206,164,114,0.8)] transition-opacity duration-300 ${
            isActive ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </button>
    );
  };

  if (!current) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0f]">
        <div className="text-sm text-[#CEA472]/70">暂无视频</div>
      </div>
    );
  }

  return (
    <div className={`absolute inset-0 overflow-hidden bg-[#0a0a0f] ${active ? '' : 'pointer-events-none'}`}>
      {/* 背景：原生 video 播放代理流。
          统一按 16:9 满宽，避免横竖屏下过度裁剪：
          手机端贴舞台带上沿（带内下方余量由底部渐变吃掉），md 以上垂直居中再上提 50px */}
      <video
        key={current.bvid}
        ref={videoRef}
        src={bilibiliStreamUrl(current.bvid)}
        poster={current.cover}
        aria-label={current.title}
        autoPlay
        loop
        playsInline
        muted={!soundOn}
        preload="auto"
        onError={() => setVideoError(true)}
        className="pointer-events-none absolute left-0 top-[calc(50%-50px)] aspect-video w-full -translate-y-1/2 object-cover max-md:top-[var(--stage-top,0px)] max-md:translate-y-0"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/75" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-black/20" />
      {/* 压暗顶部/底部，遮住播放器自带控件，保证标题与卡片可读 */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0a0a0f]/15 via-[#0a0a0f]/8 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f]/70 to-transparent" />

      {/* 视频错误态：覆盖层 + 重试按钮 */}
      {videoError && (
        <div className="absolute left-1/2 top-1/3 z-10 -translate-x-1/2 -translate-y-1/2 text-center">
          <p className="mb-3 text-sm text-white/70">视频暂时无法加载</p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-2 rounded-full border border-[#CEA472]/40 px-4 py-1.5 text-xs text-[#CEA472] transition-colors hover:bg-[#CEA472]/10"
          >
            重试
          </button>
        </div>
      )}

      {/* 底部：左侧留给固定标题 + 右侧视频帧轮播；手机端卡片贴底 */}
      <div className="absolute inset-x-0 bottom-0 z-20">
        <div className={`mx-auto ${CONTENT_MAX_WIDTH_CLASS} px-5 pb-10 md:px-6 md:pb-14`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            {/* 左下角标题由页面固定层渲染，这里只占位 */}
            <div className="hidden md:block md:w-[34%] md:flex-shrink-0" aria-hidden="true" />

            <div className="w-full md:w-[62%] md:flex-shrink-0">
              {/* 声音开关（仅图标，无背景/边框） */}
              <div className="mb-3 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setSoundOn(v => !v)}
                  aria-pressed={soundOn}
                  aria-label={soundOn ? '静音背景视频' : '取消静音，播放视频声音'}
                  className="-my-1.5 inline-flex h-11 w-11 items-center justify-center text-[#CEA472] transition-colors hover:text-[#CEA472]/70"
                >
                  {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
              </div>

              {/* 视频帧卡片：桌面一屏 5 张、手机一屏 3 张，按可用宽度等分并保持 16:9。
                  尺寸只由一屏容量决定，不随视频条数变化；整组居中，单张步进、首尾循环 */}
              <div ref={stripRef} className="relative w-full overflow-hidden">
                <div className="relative w-full" style={{ height: cardHeight || undefined }}>
                  {Array.from({ length: shownCount + 2 }, (_, idx) => idx - 1).map(slot => {
                    const virtualIndex = origin + slot;
                    const itemIndex = ((virtualIndex % total) + total) % total;
                    return renderVideoCard(videos[itemIndex], itemIndex, slot);
                  })}
                </div>
              </div>

              {/* 底部计数：当前条 / 总条数；箭头单张步进，首尾循环 */}
              <div className="mt-2 flex items-center justify-center gap-4 md:mt-3">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  disabled={total <= 1}
                  aria-hidden={total <= 1}
                  aria-label="上一个视频"
                  className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
                >
                  ←
                </button>
                <span className="min-w-20 text-center text-xs tabular-nums tracking-wider text-[#CEA472]/80">
                  {String(activeIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => step(1)}
                  disabled={total <= 1}
                  aria-hidden={total <= 1}
                  aria-label="下一个视频"
                  className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
                >
                  →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
