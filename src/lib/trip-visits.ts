'use client';

// 旅行集 → 地图打卡数据
// 由 src/content/trips/*.json（tripEntries）+ 各行程 settings 派生，
// 地区 ID 使用 region-mapping 中与地图组件一致的映射。

import { useEffect, useMemo, useState } from 'react';
import { tripEntries } from '@/lib/trips-generated';
import { tripImageUrl, type TripSettings } from '@/lib/trip-settings';
import {
  regionDisplayName,
  resolveRegionIds,
  splitPlaceTokens,
} from '@/lib/region-mapping';

export interface TripVisit {
  key: string;        // 与照片 id 区分
  slug: string;
  title: string;
  label: string;      // 列表展示文案，如「党岭 · 四川」
  regionIds: number[];
  date: string;       // YYYY-MM
  imageUrl: string;
  href: string;
}

// 图片代理不接受绝对路径；行程里历史遗留的 /data/... 已失效，直接留空避免坏图
function tripCoverUrl(cover?: string): string {
  const key = cover?.trim();
  if (!key || key.startsWith('/data/')) return '';
  return tripImageUrl(key);
}

function buildLabel(title: string, regionIds: number[]): string {
  if (regionIds.length === 0) return title;
  const names = regionIds.map(regionDisplayName);
  // 标题本身已包含全部地区名时不重复拼接（如「冰岛 · 七日冰与火」）
  if (names.every(name => title.includes(name))) return title;
  return `${title} · ${names.join('/')}`;
}

export function buildTripVisits(
  settingsMap: Record<string, TripSettings>,
): TripVisit[] {
  return tripEntries.flatMap(entry => {
    const settings = settingsMap[entry.slug] ?? {};
    const title = (settings.title || entry.trip.title || '').trim();
    const location = (settings.location || entry.trip.destination || '').trim();

    const regionIds = Array.from(
      new Set(splitPlaceTokens(location).flatMap(resolveRegionIds)),
    );
    if (regionIds.length === 0) return [];

    return [
      {
        key: `trip-${entry.slug}`,
        slug: entry.slug,
        title,
        label: buildLabel(title, regionIds),
        regionIds,
        date: (settings.startDate || entry.trip.date || '').slice(0, 7),
        imageUrl: tripCoverUrl(settings.mainCover || entry.trip.cover),
        href: `/trips/${entry.slug}`,
      },
    ];
  });
}

// 多个组件共用同一次设置拉取
let settingsPromise: Promise<Record<string, TripSettings>> | null = null;

function loadTripSettings(): Promise<Record<string, TripSettings>> {
  if (!settingsPromise) {
    settingsPromise = Promise.all(
      tripEntries.map(entry =>
        fetch(`/api/trips/${entry.slug}/settings`)
          .then(res => res.json())
          .then(
            (result: { success?: boolean; settings?: TripSettings }) =>
              [entry.slug, result.success && result.settings ? result.settings : {}] as const,
          )
          .catch(() => [entry.slug, {}] as const),
      ),
    ).then(pairs => Object.fromEntries(pairs));
  }
  return settingsPromise;
}

export function useTripVisits(): { tripVisits: TripVisit[] } {
  const [settingsMap, setSettingsMap] = useState<Record<string, TripSettings> | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTripSettings().then(map => {
      if (!cancelled) setSettingsMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const tripVisits = useMemo(
    () => (settingsMap ? buildTripVisits(settingsMap) : []),
    [settingsMap],
  );

  return { tripVisits };
}
