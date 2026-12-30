'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Calendar } from 'lucide-react';
import {
  ActivitiesMapPanel,
  ACTIVITIES_PANEL_RIGHT,
} from '@/components/activities-map-panel';
import { CollectionSubnav } from '@/components/collection-subnav';
import { CONTENT_MAX_WIDTH_CLASS } from '@/lib/layout-widths';
import { sizedImageUrl } from '@/lib/image-url';
import { prefersReducedMotion } from '@/lib/prefers-reduced-motion';
import { tripImageUrl, type TripHikingMetric } from '@/lib/trip-settings';
import type { TripTrackData, TripTrackFeature } from '@/lib/trip-gps';

export interface ActivityMapPoint {
  lat: number;
  lng: number;
  day: number;
  // 该点位在活动视图中不参与取景（航拍/机舱照等），打卡视图仍保留
  hidden?: boolean;
}

export interface ActivityTripPayload {
  index: number;
  slug: string;
  title: string;
  location: string;
  date: string;
  cover: string;
  dayCount: number;
  points: ActivityMapPoint[];
}

export interface ActivityItemPayload {
  key: string;
  type: string;
  title: string;
  tripTitle: string;
  tripIndex: number;
  location: string;
  date: string;
  day: number;
  cover: string;
  distance?: TripHikingMetric;
  ascent?: TripHikingMetric;
  // 关联照片（settings.hikingNotes[].photo）：存在时卡片封面改用这张照片
  photo?: string;
  // 关联照片解析出的坐标；缺失表示回退到按 Day 照片派生
  gps?: { lat: number; lng: number };
  href: string;
}

// 打卡：用户自定义条目（settings.checkins），坐标来自关联照片的 GPS
export interface ActivityCheckinPayload {
  key: string;
  category: string;
  title: string;
  note?: string;
  tripTitle: string;
  tripIndex: number;
  location: string;
  // 显式日期 → 第几天对应日期 → 行程月份（YYYY-MM）
  date: string;
  // 关联照片（卡片封面）；缺失时回退行程封面
  photo: string;
  cover: string;
  // 缺失表示没有可用坐标（未关联照片或照片无 GPS），地图上不出现点位
  gps?: { lat: number; lng: number };
}

interface ActivitiesPageClientProps {
  trips: ActivityTripPayload[];
  activities: ActivityItemPayload[];
  checkins: ActivityCheckinPayload[];
}

// 混排列表条目：运动与打卡共用一份按日期倒序的列表，卡片按 kind 分支渲染
type FeedItem =
  | ({ kind: 'sport' } & ActivityItemPayload)
  | ({ kind: 'checkin' } & ActivityCheckinPayload);

// 一级筛选（大类）：运动 / 打卡
type KindFilter = 'all' | 'sport' | 'checkin';

// 打卡分类：固定分类始终出现在筛选条里（顺序固定），未列出的自定义分类按名称追加在后面
const CHECKIN_CATEGORY_ORDER = ['世界遗产', '名山', '酒店', '美食'];

// 只用轨迹的活动类型：徒步默认不画该 Day 的照片散点，只保留轨迹线；
// 关联了照片时仍以那张照片的单个坐标作为描点
const TRACK_ONLY_TYPES = new Set(['徒步']);
// 运动筛选：固定展示的类型（顺序固定，便于肌肉记忆）；数据里出现的其他类型会自动追加在后面
const ALL_FILTER = 'all';
const FILTER_TYPES = ['徒步', '骑行', '冲浪', '桨板'] as const;
// 多行程合并时给 Day 加行程前缀，保证跨行程唯一（行程数 + Day 数都远小于 100）
const DAY_STRIDE = 100;
// 打卡点位共用一套 Day 键空间：统一加偏移，避免与运动的 Day 冲突（行程数 * 100 远小于该值）
const CHECKIN_DAY_BASE = 1000000;
const NAV_OFFSET = 64;

// 地图高度：移动端沿用视口相关高度；桌面端锁成整页（父级高度链已固定为 100svh - 导航）
const MAP_HEIGHT_CLASS =
  'h-[76svh] min-h-[420px] lg:h-full lg:min-h-0';

// 轨迹体积大，按行程拉一次后缓存，切换条目不再重复请求
const trackCache = new Map<string, Promise<TripTrackData | null>>();

function loadTrack(slug: string): Promise<TripTrackData | null> {
  const cached = trackCache.get(slug);
  if (cached) return cached;
  const promise = fetch(`/api/trips/${slug}/track`)
    .then(res => (res.ok ? (res.json() as Promise<{ track?: TripTrackData | null }>) : null))
    .then(data => data?.track ?? null)
    .catch(() => null);
  trackCache.set(slug, promise);
  return promise;
}

function coverUrl(cover: string | undefined, width: number): string {
  return sizedImageUrl(tripImageUrl(cover), width);
}

// 列表只按日期倒序：日期相同的保持条目在数据里的原有顺序，
// 不引入类型/分类等次级排序（Array.sort 本身稳定，这里显式用原始下标兜底）
function sortByDateDesc<T extends { date: string }>(items: T[]): T[] {
  // 与行程页口径一致：月份粒度（YYYY-MM）补成日粒度再比较
  const sortKey = (date: string) => (date.length === 7 ? `${date}-01` : date);
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const diff = sortKey(b.item.date).localeCompare(sortKey(a.item.date));
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map(({ item }) => item);
}

function metricText(metric?: TripHikingMetric, fallbackUnit = ''): string {
  if (!metric) return '';
  const unit = metric.unit || fallbackUnit;
  return `${metric.value}${unit.toLowerCase() === 'km' ? 'km' : unit}`;
}

// 自动滚动时长：与地图 flyTo 的 0.8s 对齐，列表/页面与取景同时收尾
const AUTO_SCROLL_MS = 800;
// 每帧循环的 rafId：同一滚动面再次触发时先取消上一帧循环，快速连点不会叠加多段动画
type RafSlot = { current: number | null };

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// 自算时长的滚动：不用浏览器的 smooth（时长由引擎决定，与地图飞行对不上）。
// reduce 时 duration 视为 0，直接一步到位。
function scrollWithRaf(
  rafRef: RafSlot,
  read: () => number,
  write: (value: number) => void,
  target: number,
  duration: number,
): void {
  if (rafRef.current != null) {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }
  const start = read();
  const distance = target - start;
  const ms = prefersReducedMotion() ? 0 : duration;
  if (ms <= 0 || Math.abs(distance) < 0.5) {
    write(target);
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / ms);
    if (p >= 1) {
      write(target);
      rafRef.current = null;
      return;
    }
    write(start + distance * easeInOutCubic(p));
    rafRef.current = requestAnimationFrame(step);
  };
  rafRef.current = requestAnimationFrame(step);
}

function scrollListTo(
  list: HTMLElement,
  targetTop: number,
  rafRef: RafSlot,
  duration = AUTO_SCROLL_MS,
): void {
  scrollWithRaf(
    rafRef,
    () => list.scrollTop,
    value => {
      list.scrollTop = value;
    },
    targetTop,
    duration,
  );
}

function scrollWindowTo(targetY: number, rafRef: RafSlot, duration = AUTO_SCROLL_MS): void {
  scrollWithRaf(
    rafRef,
    () => window.scrollY,
    value => window.scrollTo(0, value),
    targetY,
    duration,
  );
}

const KIND_OPTIONS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'sport', label: '运动' },
  { value: 'checkin', label: '打卡' },
];

export function ActivitiesPageClient({
  trips,
  activities,
  checkins,
}: ActivitiesPageClientProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  // 列表滚动容器：地图点位选中后只滚它，不滚 window（避免地图被带出视口）
  const listRef = useRef<HTMLDivElement | null>(null);
  // 条目 key → 按钮元素：用于把选中条目定位进列表可视区（key 含 slug，不用属性选择器）
  const itemEls = useRef(new Map<string, HTMLButtonElement>());
  // 条目滚动的 rAF id：新选中开始时先取消旧的，快速连点不会叠加多段滚动
  const scrollRaf = useRef<number | null>(null);
  // 页面滚动的 rAF id：手机端把地图带进视野时用，与列表滚动互不取消
  const pageRaf = useRef<number | null>(null);

  // null 表示「全部」：初始不选中任何条目，地图展示全部点位/轨迹总览，
  // 只有用户点击条目（或地图点位）才 flyTo 到单条
  const [sportKey, setSportKey] = useState<string | null>(null);
  const [checkinKey, setCheckinKey] = useState<string | null>(null);
  // 一级筛选：运动 / 打卡；二级筛选：运动 type 或打卡 category
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_FILTER);

  // 切大类时必须把二级筛选复位，否则会留下上一大类的类别导致列表为空
  const handleKindChange = (kind: KindFilter) => {
    setKindFilter(kind);
    setCategoryFilter(ALL_FILTER);
    setSportKey(null);
    setCheckinKey(null);
  };
  const handleCategoryChange = (category: string) => {
    setCategoryFilter(category);
    setSportKey(null);
    setCheckinKey(null);
  };

  // 运动与打卡混排成一份列表：日期倒序，同一天的运动排在打卡之前（Array.sort 稳定）
  const feed = useMemo<FeedItem[]>(
    () =>
      sortByDateDesc<FeedItem>([
        ...activities.map(item => ({ ...item, kind: 'sport' as const })),
        ...checkins.map(item => ({ ...item, kind: 'checkin' as const })),
      ]),
    [activities, checkins],
  );

  const sportTypeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activities) counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
    return counts;
  }, [activities]);

  const checkinCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of checkins) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [checkins]);

  // 二级筛选项随大类变化：固定顺序的既有类型/分类在前，数据里额外出现的类别按名称追加在后面
  const categoryOptions = useMemo(() => {
    const fixed =
      kindFilter === 'checkin'
        ? [...CHECKIN_CATEGORY_ORDER]
        : kindFilter === 'sport'
          ? [...FILTER_TYPES]
          : [...FILTER_TYPES, ...CHECKIN_CATEGORY_ORDER];
    // 只把当前大类里出现过的类别补齐在后面，避免出现跨大类的类别
    const pool = new Set<string>();
    if (kindFilter !== 'checkin') for (const type of sportTypeCounts.keys()) pool.add(type);
    if (kindFilter !== 'sport') for (const category of checkinCategoryCounts.keys()) pool.add(category);
    const extra = [...pool]
      .filter(name => !fixed.includes(name))
      .sort((a, b) => a.localeCompare(b));
    return [ALL_FILTER, ...fixed, ...extra];
  }, [kindFilter, sportTypeCounts, checkinCategoryCounts]);

  // 小类计数在当前大类范围内统计（大类为「全部」时把两类合计）
  const categoryCount = (category: string) =>
    (kindFilter === 'checkin' ? 0 : (sportTypeCounts.get(category) ?? 0)) +
    (kindFilter === 'sport' ? 0 : (checkinCategoryCounts.get(category) ?? 0));

  const visibleActivities = useMemo(() => {
    if (kindFilter === 'checkin') return [];
    return categoryFilter === ALL_FILTER
      ? activities
      : activities.filter(item => item.type === categoryFilter);
  }, [activities, kindFilter, categoryFilter]);

  const visibleCheckins = useMemo(() => {
    if (kindFilter === 'sport') return [];
    const list =
      categoryFilter === ALL_FILTER
        ? checkins
        : checkins.filter(item => item.category === categoryFilter);
    return sortByDateDesc(list);
  }, [checkins, kindFilter, categoryFilter]);

  const visibleFeed = useMemo(
    () =>
      feed.filter(item => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (categoryFilter === ALL_FILTER) return true;
        return item.kind === 'sport'
          ? item.type === categoryFilter
          : item.category === categoryFilter;
      }),
    [feed, kindFilter, categoryFilter],
  );

  // 运动地图只用「配置了活动说明的 Day」的点位，并剔除航拍/机舱等偏离轨迹的点
  const sportDayKeys = useMemo(() => {
    const keys = new Set<number>();
    for (const item of visibleActivities) keys.add(item.tripIndex * DAY_STRIDE + item.day);
    return keys;
  }, [visibleActivities]);

  // 运动地图只用「配置了活动说明的 Day」的点位，并剔除航拍/机舱等偏离轨迹的点。
  // 徒步默认只用轨迹：该 Day 的照片散点整体剔除；有关联照片时改用该照片的单个坐标。
  const sportPoints = useMemo(() => {
    const linkedByDay = new Map<number, { lat: number; lng: number }>();
    const trackOnlyDays = new Set<number>();
    for (const item of visibleActivities) {
      const dayKey = item.tripIndex * DAY_STRIDE + item.day;
      if (item.gps) {
        linkedByDay.set(dayKey, item.gps);
        continue;
      }
      if (TRACK_ONLY_TYPES.has(item.type)) trackOnlyDays.add(dayKey);
    }
    const points = trips.flatMap(trip =>
      trip.points
        .filter(point => !point.hidden && sportDayKeys.has(trip.index * DAY_STRIDE + point.day))
        .map(point => ({ lat: point.lat, lng: point.lng, day: trip.index * DAY_STRIDE + point.day }))
        .filter(point => !linkedByDay.has(point.day) && !trackOnlyDays.has(point.day)),
    );
    for (const [day, gps] of linkedByDay) {
      points.push({ lat: gps.lat, lng: gps.lng, day });
    }
    return points;
  }, [trips, sportDayKeys, visibleActivities]);

  // 打卡点位：每条可见打卡一个独立 Day 键（CHECKIN_DAY_BASE + 下标），与运动的 Day 键不冲突，
  // 选中时既靠 activePoiKey 高亮，也不会点亮任何一天的照片散点
  const checkinPois = useMemo(
    () =>
      visibleCheckins.flatMap((item, index) =>
        item.gps
          ? [{ key: item.key, lat: item.gps.lat, lng: item.gps.lng, day: CHECKIN_DAY_BASE + index }]
          : [],
      ),
    [visibleCheckins],
  );

  const trackSlugs = useMemo(() => {
    const indexes = new Set(visibleActivities.map(item => item.tripIndex));
    return [...indexes]
      .map(index => trips[index]?.slug)
      .filter((slug): slug is string => Boolean(slug));
  }, [visibleActivities, trips]);

  const [sportTrack, setSportTrack] = useState<TripTrackData | null>(null);

  // 轨迹懒加载：把各行程 track-dayN.json 合并成一份，并把 Day 重映射成跨行程唯一键
  useEffect(() => {
    let cancelled = false;
    const indexBySlug = new Map(trips.map(trip => [trip.slug, trip.index]));

    Promise.all(trackSlugs.map(slug => loadTrack(slug).then(track => ({ slug, track })))).then(
      list => {
        if (cancelled) return;
        const features: TripTrackFeature[] = [];
        for (const { slug, track } of list) {
          const tripIndex = indexBySlug.get(slug);
          if (!track || tripIndex == null) continue;
          for (const feature of track.features) {
            const day = Number(feature.properties?.day);
            if (!Number.isFinite(day)) continue;
            features.push({
              ...feature,
              properties: { ...(feature.properties ?? {}), day: tripIndex * DAY_STRIDE + day },
            });
          }
        }
        setSportTrack(
          features.length > 0 ? { type: 'FeatureCollection', name: 'tracks', features } : null,
        );
      },
    );

    return () => {
      cancelled = true;
    };
  }, [trackSlugs, trips]);

  // 只在筛选命中的 Day 上画轨迹（总览暗金与当天亮金都用这份数据）
  const visibleTrack = useMemo(() => {
    if (!sportTrack) return null;
    const features = sportTrack.features.filter(feature =>
      sportDayKeys.has(Number(feature.properties?.day)),
    );
    return features.length > 0 ? { ...sportTrack, features } : null;
  }, [sportTrack, sportDayKeys]);

  const selectedSport = useMemo(
    () => visibleActivities.find(item => item.key === sportKey) ?? null,
    [visibleActivities, sportKey],
  );
  const selectedCheckinIndex = useMemo(
    () => visibleCheckins.findIndex(item => item.key === checkinKey),
    [visibleCheckins, checkinKey],
  );
  const selectedCheckin = selectedCheckinIndex >= 0 ? visibleCheckins[selectedCheckinIndex] : null;

  const activeDay = selectedSport
    ? selectedSport.tripIndex * DAY_STRIDE + selectedSport.day
    : selectedCheckinIndex >= 0
      ? CHECKIN_DAY_BASE + selectedCheckinIndex
      : 0;

  // 切筛选后列表容器不重挂（容器 key 已移除），滚动位置需要显式归零：
  // 直接赋值 scrollTop，不走 smooth，避免带惯性/缓动
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = 0;
  }, [kindFilter, categoryFilter]);

  // 地图点位选中（或列表选中）后，条目若已超出列表可视区，只滚列表容器把条目带进来；
  // 已在可视区内则完全不动，避免列表无谓跳动。
  // 时长与地图 flyTo 一致（800ms），缓动 easeInOutCubic，列表滚动与地图取景同时收尾。
  useEffect(() => {
    const list = listRef.current;
    const key = sportKey ?? checkinKey;
    if (!list || !key) return;
    const el = itemEls.current.get(key);
    if (!el) return;
    const listBox = list.getBoundingClientRect();
    const itemBox = el.getBoundingClientRect();
    if (itemBox.top >= listBox.top && itemBox.bottom <= listBox.bottom) return;

    const target = list.scrollTop + (itemBox.top - listBox.top) - 8;

    scrollListTo(list, target, scrollRaf);

    // 用户主动干预（滚轮 / 触摸 / 按住滚动条）立即接管，取消自动滚动
    const cancel = () => {
      if (scrollRaf.current != null) {
        cancelAnimationFrame(scrollRaf.current);
        scrollRaf.current = null;
      }
    };
    list.addEventListener('wheel', cancel, { once: true, passive: true });
    list.addEventListener('touchstart', cancel, { once: true, passive: true });
    list.addEventListener('pointerdown', cancel, { once: true });

    return () => {
      cancel();
      list.removeEventListener('wheel', cancel);
      list.removeEventListener('touchstart', cancel);
      list.removeEventListener('pointerdown', cancel);
    };
  }, [sportKey, checkinKey]);

  // 条目在手机端往往离地图较远：选中后把地图带进视野，交互才有反馈
  const revealMap = () => {
    const el = mapRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    if (rect.top >= NAV_OFFSET - 8 && rect.bottom <= window.innerHeight) return;
    // 与列表同一条 rAF 实现：800ms 到位，reduce 时一步到位
    scrollWindowTo(window.scrollY + rect.top - NAV_OFFSET, pageRaf);
  };

  // 左上角说明：选中条目时显示该条信息，否则显示当前可见范围的两类计数
  const captionTitle = selectedSport
    ? selectedSport.title
    : selectedCheckin
      ? selectedCheckin.title
      : categoryFilter === ALL_FILTER
        ? kindFilter === 'all'
          ? '全部'
          : kindFilter === 'sport'
            ? '运动'
            : '打卡'
        : categoryFilter;

  // 全览计数：选了小类时只报当前条数；未选小类时按大类报两类计数（大类单一类型时只显示那一类）
  const visibleCountText =
    categoryFilter !== ALL_FILTER
      ? `${visibleFeed.length} 条`
      : kindFilter === 'sport'
        ? `${visibleActivities.length} 次运动`
        : kindFilter === 'checkin'
          ? `${visibleCheckins.length} 个打卡`
          : `${visibleActivities.length} 次运动 · ${visibleCheckins.length} 个打卡`;

  const captionDetail = selectedSport
    ? [
        selectedSport.date,
        metricText(selectedSport.distance, 'km'),
        metricText(selectedSport.ascent, 'm'),
      ]
        .filter(Boolean)
        .join(' · ')
    : selectedCheckin
      ? [selectedCheckin.date, selectedCheckin.category, selectedCheckin.tripTitle]
          .filter(Boolean)
          .join(' · ')
      : visibleCountText;

  return (
    // 桌面端整页铺满：高度锁在「视口 - 导航」，不产生文档纵向滚动，地图吃掉剩余区域；
    // 移动端保持原来的文档流（地图 + 列表上下排列，可滚动）
    <main className="relative z-10 min-h-screen pt-14 pb-24 lg:flex lg:h-[100svh] lg:min-h-0 lg:flex-col lg:overflow-hidden lg:pb-0">
      {/* 旅行集二级入口：与地图说明共用同一条内容边界（居中留白 + 48px 内边距） */}
      <div className={`${CONTENT_MAX_WIDTH_CLASS} mx-auto w-full px-4 lg:px-12`}>
        <div className="pb-4">
          <CollectionSubnav current="activities" />
        </div>
      </div>
      <section aria-labelledby="activities-heading" className="lg:min-h-0 lg:flex-1">
        <h2 id="activities-heading" className="sr-only">
          活动汇总
        </h2>

        <div ref={mapRef} className="relative lg:h-full">
          <ActivitiesMapPanel
            label="活动地图"
            points={sportPoints}
            pois={checkinPois}
            track={visibleTrack}
            activeDay={activeDay}
            activePoiKey={selectedCheckin?.key ?? null}
            fitAllWhenIdle
            showAllTracks
            onSelectDay={day => {
              const matched = visibleActivities.find(
                item => item.tripIndex * DAY_STRIDE + item.day === day,
              );
              if (matched) {
                setCheckinKey(null);
                setSportKey(matched.key);
              }
            }}
            onSelectPoi={key => {
              setSportKey(null);
              setCheckinKey(key);
            }}
            heightClassName={MAP_HEIGHT_CLASS}
            panelWidth={360}
            // 与行程页同一套取景（最大 zoom 15）：选中单条活动时轨迹尺寸可比
            maxFitZoom={15}
            caption={
              <div className="animate-section-in" style={{ animationDelay: '200ms' }}>
                <div className="text-xl font-semibold leading-snug text-white">
                  {captionTitle}
                </div>
                <div className="mt-2 text-[13px] text-white/55">{captionDetail}</div>
              </div>
            }
          />

          {/* 桌面=悬浮在地图之上的毛玻璃面板（半透明深底 + 背后模糊，无边框无圆角，能透出下方地图）；
              移动端=地图下方的文档流区块（上下分区，不重叠），保持不透明深底、不加 backdrop-filter。
              移动端补一层与地图同色的深底：列表背后不再是地图而是全局背景照片，没有底色会露出亮带 */}
          <div
            className="pointer-events-auto z-20 flex h-[46svh] max-h-[calc(76svh-11rem)] flex-col bg-[#0a0a0f] lg:absolute lg:inset-x-0 lg:top-6 lg:bottom-12 lg:left-auto lg:right-[var(--act-panel-right)] lg:h-auto lg:max-h-none lg:w-[360px] lg:bg-[#0a0a0f]/45 lg:shadow-[0_18px_50px_-12px_rgba(0,0,0,0.8)] lg:backdrop-blur-[10px]"
            // 桌面端与地图左上说明共用同一条内容边界（居中留白 + 内边距）；移动端与地图同宽上下堆叠
            style={{ ['--act-panel-right' as string]: ACTIVITIES_PANEL_RIGHT }}
          >
            <div
              className="relative z-10 animate-section-in px-4 pb-2 pt-3 lg:bg-gradient-to-b lg:from-black/30 lg:to-transparent lg:pt-2 [text-shadow:0_1px_3px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.9)]"
              style={{ animationDelay: '300ms' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xl font-semibold text-white">活动</span>
                <span className="shrink-0 text-[12px] text-white/45">
                  {visibleFeed.length} 条
                </span>
              </div>
              {/* 大类筛选：运动与打卡共用一张地图、一份列表 */}
              <div
                role="group"
                aria-label="大类筛选"
                className="mt-1 flex flex-nowrap items-center gap-x-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <span className="shrink-0 text-sm text-gray-400">大类：</span>
                {KIND_OPTIONS.map((option, index) => {
                  const active = kindFilter === option.value;
                  return (
                    <span key={option.value} className="flex shrink-0 items-center">
                      {/* 只在「全部」与「运动」之间保留竖线分隔，「运动 / 打卡」直接挨着 */}
                      {index === 1 && <span className="px-0.5 text-[#CEA472]/30">|</span>}
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleKindChange(option.value)}
                        className={`animate-chip-in shrink-0 px-2 py-1.5 text-sm font-medium transition-[color,background-color] ${
                          active ? 'text-[#CEA472]' : 'text-white/80 hover:text-[#CEA472]'
                        }`}
                      >
                        {option.label}
                      </button>
                    </span>
                  );
                })}
              </div>
              {/* 小类筛选：运动为活动类型，打卡为打卡分类；视觉与影像集（/photos）分类筛选一致 */}
              <div
                role="group"
                aria-label="小类筛选"
                className="mt-1 flex flex-nowrap items-center gap-x-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <span className="shrink-0 text-sm text-gray-400">小类：</span>
                <button
                  type="button"
                  aria-pressed={categoryFilter === ALL_FILTER}
                  onClick={() => handleCategoryChange(ALL_FILTER)}
                  className={`animate-chip-in shrink-0 px-2 py-1.5 text-sm font-medium transition-[color,background-color] ${
                    categoryFilter === ALL_FILTER
                      ? 'text-[#CEA472]'
                      : 'text-white/80 hover:text-[#CEA472]'
                  }`}
                >
                  全部
                </button>
                <span className="shrink-0 text-[#CEA472]/30">|</span>
                {categoryOptions
                  .filter(category => category !== ALL_FILTER)
                  .map(category => {
                    const active = categoryFilter === category;
                    const count = categoryCount(category);
                    const disabled = count === 0;
                    return (
                      <button
                        key={category}
                        type="button"
                        disabled={disabled}
                        aria-pressed={active}
                        onClick={() => handleCategoryChange(category)}
                        className={`animate-chip-in shrink-0 px-2 py-1.5 text-sm font-medium transition-[color,background-color] ${
                          active ? 'text-[#CEA472]' : 'text-white/80 hover:text-[#CEA472]'
                        } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
                      >
                        {category}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div className="relative min-h-0 flex-1">
              <div
                ref={listRef}
                className="photo-grid-fade h-full space-y-2 overflow-y-auto px-3 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(206,164,114,0.45)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CEA472]/40 [&::-webkit-scrollbar-track]:bg-transparent"
              >
                {visibleFeed.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-4 text-center text-white/40">
                    <p className="text-sm">暂无记录</p>
                    <p className="mt-1 text-xs">切换到「全部」查看其他类型</p>
                  </div>
                ) : (
                  visibleFeed.map((item, index) => {
                    const active =
                      item.kind === 'sport' ? item.key === sportKey : item.key === checkinKey;
                    // 运动：关联照片优先做封面，取消关联回到行程封面
                    // 打卡：关联照片优先，未关联时回退行程封面
                    const cover = coverUrl(
                      item.kind === 'sport' ? item.photo ?? item.cover : item.photo || item.cover,
                      400,
                    );
                    // 统计文本：里程 · 爬升（缺失的不显示）；打卡没有统计数据
                    const statText =
                      item.kind === 'sport'
                        ? [
                            metricText(item.distance, 'km'),
                            metricText(item.ascent, 'm'),
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : '';
                    return (
                      <div
                        key={`${item.kind}-${item.key}`}
                        className="photo-card relative"
                        style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          title={item.kind === 'checkin' ? item.note : undefined}
                          ref={el => {
                            if (el) itemEls.current.set(item.key, el);
                            else itemEls.current.delete(item.key);
                          }}
                          onClick={() => {
                            if (item.kind === 'sport') {
                              // 运动与打卡选中互斥；再次点击同一条 = 回到全览
                              setCheckinKey(null);
                              setSportKey(prev => (prev === item.key ? null : item.key));
                            } else {
                              setSportKey(null);
                              setCheckinKey(prev => (prev === item.key ? null : item.key));
                            }
                            revealMap();
                          }}
                          className={`group flex w-full items-stretch gap-3 overflow-hidden text-left transition-[background-color,color,box-shadow] duration-300 ${
                            active
                              ? 'bg-[#CEA472]/10 shadow-[inset_0_0_0_1px_rgba(206,164,114,0.55)]'
                              : 'bg-black/40 backdrop-blur-sm hover:bg-black/60'
                          }`}
                        >
                          <div className="relative w-[84px] shrink-0 self-stretch overflow-hidden bg-black/40 sm:w-[92px]">
                            {cover && (
                              <Image
                                src={cover}
                                alt=""
                                fill
                                sizes="92px"
                                className="object-cover transition-transform duration-700 group-hover:scale-110"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 py-2 pr-3">
                            <h4
                              className={`truncate text-sm font-semibold transition-colors ${
                                active ? 'text-[#CEA472]' : 'text-white group-hover:text-[#CEA472]'
                              }`}
                            >
                              {item.title}
                            </h4>
                            <p className="mt-0.5 truncate text-[11px] text-white/40">
                              {[item.tripTitle, item.location].filter(Boolean).join(' · ')}
                            </p>
                            <div className="mt-0.5 inline-flex max-w-full items-center gap-1 text-[11px] text-white/50">
                              <Calendar className="h-3 w-3 shrink-0 text-[#CEA472]/70" />
                              <span className="shrink-0">
                                {(item.date ?? '').replace(/-/g, '.')}
                              </span>
                              <span className="shrink-0 text-white/30">·</span>
                              <span className="truncate text-[#CEA472]/70">
                                {item.kind === 'sport' ? item.type : item.category}
                              </span>
                              {statText ? (
                                <>
                                  <span className="shrink-0 text-white/30">·</span>
                                  <span className="truncate">{statText}</span>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </button>
                        {/* 选中金线：独立覆盖层，常驻并靠 opacity 淡入淡出，图片/内容不会压住它 */}
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 z-10 ring-1 ring-inset ring-[#CEA472] transition-opacity duration-150 ${
                            active ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                      </div>
                    );
                  })
                )}
              </div>
              <div
                aria-hidden="true"
                // 桌面端面板是半透明毛玻璃，底部淡出改用轻度黑，避免压出一条深色带
                className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[#0a0a0f] to-transparent lg:from-black/35"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
