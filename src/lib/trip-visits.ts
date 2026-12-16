'use client';

// 旅行集 → 地图打卡数据
// 由 src/content/trips/*.json（tripEntries）+ 各行程 settings 派生，
// 地区 ID 使用 region-mapping 中与地图组件一致的映射。

import { useEffect, useMemo, useState } from 'react';
import { tripEntries } from '@/lib/trips-generated';
import { tripImageUrl, type TripSettings } from '@/lib/trip-settings';
import { cachedFetch } from '@/lib/request-cache';
import {
  resolveRegionIds,
  splitPlaceTokens,
} from '@/lib/region-mapping';

export interface TripVisit {
  key: string;        // 与照片 id 区分
  slug: string;
  title: string;      // 地点名，如「济州岛」「党岭」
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
        // 与首页旅行集轮播共用同一次请求（并发去重 + 30s 缓存），避免各拉一遍
        cachedFetch<{ success?: boolean; settings?: TripSettings }>(
          `/api/trips/${entry.slug}/settings`,
        )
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
