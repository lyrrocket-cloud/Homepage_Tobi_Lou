'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import Image from 'next/image';
import { Calendar } from 'lucide-react';
import { ActivitiesMapPanel } from '@/components/activities-map-panel';
import { sizedImageUrl } from '@/lib/image-url';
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

// 打卡分类固定优先级：常见分类在前，未列出的分类按条目数降序排在后面
const CHECKIN_CATEGORY_ORDER = ['世界遗产', '名山', '酒店', '美食'];

// 分组固定优先级：常见类型在前，未列出的类型按条目数降序排在后面
const TYPE_ORDER = ['徒步', '骑行', '桨板', '冲浪', '瀑降'];
// 只用轨迹的活动类型：徒步默认不画该 Day 的照片散点，只保留轨迹线；
// 关联了照片时仍以那张照片的单个坐标作为描点
const TRACK_ONLY_TYPES = new Set(['徒步']);
// 运动筛选：固定展示的类型（顺序固定，便于肌肉记忆）；数据里出现的其他类型会自动追加在后面
const ALL_FILTER = 'all';
const FILTER_TYPES = ['徒步', '骑行', '冲浪', '桨板'] as const;
// 多行程合并时给 Day 加行程前缀，保证跨行程唯一（行程数 + Day 数都远小于 100）
const DAY_STRIDE = 100;
const NAV_OFFSET = 64;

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

function byDateDesc(a: ActivityItemPayload, b: ActivityItemPayload): number {
  const diff = b.date.localeCompare(a.date);
  return diff !== 0 ? diff : a.tripTitle.localeCompare(b.tripTitle);
}

function metricText(metric?: TripHikingMetric, fallbackUnit = ''): string {
  if (!metric) return '';
  return `${metric.value}${metric.unit || fallbackUnit}`;
}

export function ActivitiesPageClient({
  trips,
  activities,
  checkins,
}: ActivitiesPageClientProps) {
  const sportsMapRef = useRef<HTMLDivElement | null>(null);
  const checkinMapRef = useRef<HTMLDivElement | null>(null);

  // null 表示「全部」：初始不选中任何活动，地图展示全部点位/轨迹总览，
  // 只有用户点击条目（或地图点位）才 flyTo 到单条
  const [sportKey, setSportKey] = useState<string | null>(null);
  // 打卡按条目选中（不再是按行程聚合）
  const [checkinKey, setCheckinKey] = useState<string | null>(null);
  // 运动筛选：只作用于「运动」块（记录列表 + 地图点位/轨迹）；打卡块按分类分组，不参与筛选
  const [filter, setFilter] = useState<string>(ALL_FILTER);

  const sportActivities = useMemo(
    () => (filter === ALL_FILTER ? activities : activities.filter(item => item.type === filter)),
    [activities, filter],
  );

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activities) counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
    return counts;
  }, [activities]);

  // 固定类型始终显示（无条目时置灰不可点）；数据里额外出现的类型追加在后面，避免条目不可达
  const filterOptions = useMemo(() => {
    const extra = [...typeCounts.keys()]
      .filter(type => !(FILTER_TYPES as readonly string[]).includes(type))
      .sort((a, b) => a.localeCompare(b));
    return [ALL_FILTER, ...FILTER_TYPES, ...extra];
  }, [typeCounts]);

  const sections = useMemo(() => {
    const grouped = new Map<string, ActivityItemPayload[]>();
    for (const item of sportActivities) {
      const bucket = grouped.get(item.type);
      if (bucket) bucket.push(item);
      else grouped.set(item.type, [item]);
    }
    return [...grouped.entries()]
      .map(([type, items]) => ({ type, items: items.slice().sort(byDateDesc) }))
      .sort((a, b) => {
        const aRank = TYPE_ORDER.indexOf(a.type);
        const bRank = TYPE_ORDER.indexOf(b.type);
        if (aRank !== -1 || bRank !== -1) {
          if (aRank === -1) return 1;
          if (bRank === -1) return -1;
          return aRank - bRank;
        }
        if (a.items.length !== b.items.length) return b.items.length - a.items.length;
        return a.type.localeCompare(b.type);
      });
  }, [sportActivities]);

  // 运动地图只用「配置了活动说明的 Day」的点位，并剔除航拍/机舱等偏离轨迹的点
  const sportDayKeys = useMemo(() => {
    const keys = new Set<number>();
    for (const item of sportActivities) keys.add(item.tripIndex * DAY_STRIDE + item.day);
    return keys;
  }, [sportActivities]);

  // 运动地图只用「配置了活动说明的 Day」的点位，并剔除航拍/机舱等偏离轨迹的点。
  // 徒步默认只用轨迹：该 Day 的照片散点整体剔除；有关联照片时改用该照片的单个坐标。
  const sportPoints = useMemo(() => {
    const linkedByDay = new Map<number, { lat: number; lng: number }>();
    const trackOnlyDays = new Set<number>();
    for (const item of sportActivities) {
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
  }, [trips, sportDayKeys, sportActivities]);

  // 打卡分类分组：固定优先级在前，其余按条目数降序；空分类不渲染
  const checkinGroups = useMemo(() => {
    const grouped = new Map<string, ActivityCheckinPayload[]>();
    for (const item of checkins) {
      const bucket = grouped.get(item.category);
      if (bucket) bucket.push(item);
      else grouped.set(item.category, [item]);
    }
    return [...grouped.entries()]
      .map(([category, items]) => ({ category, items }))
      .sort((a, b) => {
        const aRank = CHECKIN_CATEGORY_ORDER.indexOf(a.category);
        const bRank = CHECKIN_CATEGORY_ORDER.indexOf(b.category);
        if (aRank !== -1 || bRank !== -1) {
          if (aRank === -1) return 1;
          if (bRank === -1) return -1;
          return aRank - bRank;
        }
        if (a.items.length !== b.items.length) return b.items.length - a.items.length;
        return a.category.localeCompare(b.category);
      });
  }, [checkins]);

  // 打卡地图只画自定义条目的点位：每条一个独立 Day 键（序号 + 1），便于单点高亮
  const checkinPoints = useMemo(
    () =>
      checkins.flatMap((item, index) =>
        item.gps ? [{ lat: item.gps.lat, lng: item.gps.lng, day: index + 1 }] : [],
      ),
    [checkins],
  );

  const trackSlugs = useMemo(() => {
    const indexes = new Set(sportActivities.map(item => item.tripIndex));
    return [...indexes]
      .map(index => trips[index]?.slug)
      .filter((slug): slug is string => Boolean(slug));
  }, [sportActivities, trips]);

  const [sportTrack, setSportTrack] = useState<TripTrackData | null>(null);
  // 轨迹是否已加载完：徒步默认只用轨迹，加载完成前不能因为「0 个点位」就判定为无内容
  const [trackLoaded, setTrackLoaded] = useState(false);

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
        setTrackLoaded(true);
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
    () => sportActivities.find(item => item.key === sportKey) ?? null,
    [sportActivities, sportKey],
  );
  const selectedCheckinIndex = useMemo(
    () => checkins.findIndex(item => item.key === checkinKey),
    [checkins, checkinKey],
  );
  const selectedCheckin = selectedCheckinIndex >= 0 ? checkins[selectedCheckinIndex] : null;

  const sportsActiveDay = selectedSport
    ? selectedSport.tripIndex * DAY_STRIDE + selectedSport.day
    : 0;
  const checkinActiveDay = selectedCheckinIndex >= 0 ? selectedCheckinIndex + 1 : 0;

  // 条目在手机端往往离地图较远：选中后把地图带进视野，交互才有反馈
  const revealMap = (ref: RefObject<HTMLDivElement | null>) => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    if (rect.top >= NAV_OFFSET - 8 && rect.bottom <= window.innerHeight) return;
    window.scrollTo({ top: window.scrollY + rect.top - NAV_OFFSET, behavior: 'smooth' });
  };

  const checkinCategoryCount = checkinGroups.length;
  const trackCount = visibleTrack?.features.length ?? 0;

  return (
    <main className="relative z-10 min-h-screen pt-11 pb-24">
      <div className="space-y-16 sm:space-y-20">
          {/* ===================== 运动 ===================== */}
          <section aria-labelledby="activities-sports">
            <h2 id="activities-sports" className="sr-only">
              运动
            </h2>

            {sportActivities.length === 0 ||
            (sportPoints.length === 0 && trackCount === 0 && trackLoaded) ? (
              <div className="mx-auto mt-4 flex h-40 max-w-6xl flex-col items-center justify-center border border-white/5 bg-black/30 px-4 text-white/40">
                <p className="text-sm">
                  {filter === ALL_FILTER ? '暂无运动记录' : `「${filter}」暂无记录`}
                </p>
                <p className="mt-1 text-xs">
                  {filter === ALL_FILTER
                    ? '在旅行集行程中添加活动说明后会自动出现在这里'
                    : '切换到「全部」查看其他类型的活动'}
                </p>
              </div>
            ) : (
              <div ref={sportsMapRef} className="relative">
                <ActivitiesMapPanel
                  label="运动轨迹地图"
                  points={sportPoints}
                  track={visibleTrack}
                  activeDay={sportsActiveDay}
                  fitAllWhenIdle
                  showAllTracks
                  onSelectDay={day => {
                    const matched = sportActivities.find(
                      item => item.tripIndex * DAY_STRIDE + item.day === day,
                    );
                    if (matched) setSportKey(matched.key);
                  }}
                  heightClassName="h-[76svh] min-h-[420px] lg:h-[calc(100svh-6.5rem)] lg:min-h-[560px]"
                  panelWidth={360}
                  caption={
                    <div>
                      <div className="text-xl font-semibold leading-snug text-white sm:text-2xl">
                        {selectedSport
                          ? selectedSport.title
                          : filter === ALL_FILTER
                            ? '全部'
                            : `全部${filter}`}
                      </div>
                      <div className="mt-2 text-[13px] text-white/55">
                        {selectedSport
                          ? [
                              selectedSport.date,
                              metricText(selectedSport.distance, 'km'),
                              metricText(selectedSport.ascent, 'm'),
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : [...typeCounts.entries()]
                              .filter(([, count]) => count > 0)
                              .sort((a, b) => {
                                const ra = TYPE_ORDER.indexOf(a[0]);
                                const rb = TYPE_ORDER.indexOf(b[0]);
                                if (ra === -1 && rb === -1) return a[0].localeCompare(b[0]);
                                if (ra === -1) return 1;
                                if (rb === -1) return -1;
                                return ra - rb;
                              })
                              .map(([type, count]) => `${type} ${count}`)
                              .join('、')}
                      </div>
                    </div>
                  }
                />

                {/* 浮层内容：桌面=右侧栏，移动端=底部抽屉；无背景板，靠文字阴影保证可读性 */}
                <div className="pointer-events-auto absolute inset-x-0 bottom-8 z-20 flex h-[32svh] flex-col lg:top-6 lg:bottom-12 lg:left-auto lg:right-0 lg:h-auto lg:w-[360px]">
                  <div className="px-4 pb-2 pt-3 lg:pt-0 [text-shadow:0_1px_3px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.9)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-2xl font-semibold text-white">运动</span>
                    </div>
                    {/* 类型筛选：视觉与影像集（/photos）分类筛选一致 */}
                    <div
                      role="group"
                      aria-label="运动类型筛选"
                      className="mt-1 flex flex-nowrap items-center gap-x-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      <span className="shrink-0 text-[13px] text-white/45">类型：</span>
                      <button
                        type="button"
                        aria-pressed={filter === ALL_FILTER}
                        onClick={() => setFilter(ALL_FILTER)}
                        className={`animate-chip-in shrink-0 px-1.5 py-1 text-[13px] font-medium transition-colors ${
                          filter === ALL_FILTER
                            ? 'text-[#CEA472]'
                            : 'text-white/80 hover:text-[#CEA472]'
                        }`}
                      >
                        全部
                      </button>
                      <span className="shrink-0 text-[#CEA472]/30">|</span>
                      {filterOptions
                        .filter(type => type !== ALL_FILTER)
                        .map(type => {
                          const active = filter === type;
                          const count = typeCounts.get(type) ?? 0;
                          const disabled = count === 0;
                          return (
                            <button
                              key={type}
                              type="button"
                              disabled={disabled}
                              aria-pressed={active}
                              onClick={() => setFilter(type)}
                              className={`animate-chip-in shrink-0 px-1.5 py-1 text-[13px] font-medium transition-colors ${
                                active ? 'text-[#CEA472]' : 'text-white/80 hover:text-[#CEA472]'
                              } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
                            >
                              {type}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(206,164,114,0.45)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CEA472]/40 [&::-webkit-scrollbar-track]:bg-transparent">
                    {sections.map((group, groupIndex) => (
                    <div key={group.type} className="space-y-2">
                      <div
                        className="flex items-baseline gap-2 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)] animate-section-in"
                        style={{ animationDelay: `${groupIndex * 60}ms` }}
                      >
                        <h3 className="text-[13px] font-medium text-white">{group.type}</h3>
                      </div>

                      <div className="space-y-2">
                        {group.items.map((item, index) => {
                          const active = item.key === sportKey;
                          // 关联了照片就用这张照片做封面，取消关联回到行程封面
                          const cover = coverUrl(item.photo ?? item.cover, 200);
                          return (
                            <div
                              key={item.key}
                              className="photo-card relative"
                              style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
                            >
                              <button
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  // 再次点击同一条 = 回到全览
                                  setSportKey(prev => (prev === item.key ? null : item.key));
                                  revealMap(sportsMapRef);
                                }}
                                className={`group flex w-full items-stretch gap-3 overflow-hidden text-left transition-colors duration-500 ${
                                  active
                                    ? 'bg-[#CEA472]/10'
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
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-white/50">
                                    <span className="inline-flex items-center gap-1">
                                      <Calendar className="h-3 w-3 text-[#CEA472]/70" />
                                      {item.date}
                                    </span>
                                  </div>
                                </div>
                              </button>
                              {/* 选中金线：独立覆盖层，图片/内容不会压住它 */}
                              {active && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 z-10 ring-1 ring-inset ring-[#CEA472]"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ===================== 打卡 ===================== */}
          <section aria-labelledby="activities-checkin">
            <h2 id="activities-checkin" className="sr-only">
              打卡
            </h2>

            {checkins.length === 0 ? (
              <div className="mx-auto mt-4 flex h-40 max-w-6xl flex-col items-center justify-center border border-white/5 bg-black/30 px-4 text-white/40">
                <p className="text-sm">暂无打卡条目</p>
                <p className="mt-1 text-xs">在行程设置 → 活动 → 打卡里添加条目后会自动出现在这里</p>
              </div>
            ) : (
              <div ref={checkinMapRef} className="relative">
                <ActivitiesMapPanel
                  label="打卡点位地图"
                  points={checkinPoints}
                  activeDay={checkinActiveDay}
                  fitAllWhenIdle
                  onSelectDay={day => {
                    const matched = checkins[day - 1];
                    if (matched) setCheckinKey(matched.key);
                  }}
                  heightClassName="h-[76svh] min-h-[420px] lg:h-[calc(100svh-6.5rem)] lg:min-h-[560px]"
                  panelWidth={360}
                  caption={
                    <div>
                      <div className="text-xl font-semibold leading-snug text-white sm:text-2xl">
                        {selectedCheckin ? selectedCheckin.title : '全部'}
                      </div>
                      <div className="mt-2 text-[13px] text-white/55">
                        {selectedCheckin
                          ? [selectedCheckin.date, selectedCheckin.category, selectedCheckin.tripTitle]
                              .filter(Boolean)
                              .join(' · ')
                          : `${checkins.length} 个打卡 · ${checkinCategoryCount} 个分类`}
                      </div>
                    </div>
                  }
                />

                {/* 浮层内容：桌面=右侧栏，移动端=底部抽屉；无背景板，靠文字阴影保证可读性 */}
                <div className="pointer-events-auto absolute inset-x-0 bottom-8 z-20 flex h-[32svh] flex-col lg:top-6 lg:bottom-12 lg:left-auto lg:right-0 lg:h-auto lg:w-[360px]">
                  <div className="flex items-center justify-between gap-2 px-4 py-2.5 lg:pt-0 [text-shadow:0_1px_3px_rgba(0,0,0,0.95),0_0_10px_rgba(0,0,0,0.9)]">
                    <span className="truncate text-2xl font-semibold text-white">打卡</span>
                  </div>

                  <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(206,164,114,0.45)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CEA472]/40 [&::-webkit-scrollbar-track]:bg-transparent">
                    {checkinGroups.map((group, groupIndex) => (
                      <div key={group.category} className="space-y-2">
                        <div
                          className="flex items-baseline gap-2 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)] animate-section-in"
                          style={{ animationDelay: `${groupIndex * 60}ms` }}
                        >
                          <h3 className="text-[13px] font-medium text-white">{group.category}</h3>
                          <span className="text-[11px] text-[#CEA472]/70">
                            {group.items.length}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {group.items.map((item, index) => {
                            const active = item.key === checkinKey;
                            // 关联照片优先作为封面，未关联时回退到行程封面
                            const cover = coverUrl(item.photo || item.cover, 200);
                            return (
                              <div
                                key={item.key}
                                className="photo-card relative"
                                style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
                              >
                                <button
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => {
                                    // 再次点击同一条 = 回到全览
                                    setCheckinKey(prev => (prev === item.key ? null : item.key));
                                    revealMap(checkinMapRef);
                                  }}
                                  className={`group flex w-full items-stretch gap-3 overflow-hidden text-left transition-colors duration-500 ${
                                    active
                                      ? 'bg-[#CEA472]/10'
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
                                        active
                                          ? 'text-[#CEA472]'
                                          : 'text-white group-hover:text-[#CEA472]'
                                      }`}
                                    >
                                      {item.title}
                                    </h4>
                                    <p className="mt-0.5 truncate text-[11px] text-white/40">
                                      {[item.tripTitle, item.location].filter(Boolean).join(' · ')}
                                    </p>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-white/50">
                                      <span className="inline-flex items-center gap-1">
                                        <Calendar className="h-3 w-3 text-[#CEA472]/70" />
                                        {item.date}
                                      </span>
                                      <span className="truncate text-[#CEA472]/70">
                                        {item.category}
                                      </span>
                                    </div>
                                    {item.note && (
                                      <p className="mt-0.5 truncate text-[11px] text-white/40">
                                        {item.note}
                                      </p>
                                    )}
                                  </div>
                                </button>
                                {/* 选中金线：独立覆盖层，图片/内容不会压住它 */}
                                {active && (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 z-10 ring-1 ring-inset ring-[#CEA472]"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
      </div>
    </main>
  );
}
