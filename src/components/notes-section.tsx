'use client';

import { useEffect, useMemo, useState } from 'react';
import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';
import { formatTripDate } from '@/lib/trips';
import {
  applyTripSettings,
  tripImageUrl,
  type TripSettings,
} from '@/lib/trip-settings';
import { tripEntries } from '@/lib/trips-generated';
import { cachedFetch } from '@/lib/request-cache';
import { sizedImageUrl } from '@/lib/image-url';

interface CarouselEntry {
  date: string;
  photo: Photo;
}

// 行程列表由 src/content/trips/*.json 自动派生；已有同名游记的行程不重复展示
const noteSlugs = new Set(notesIndex.map(note => note.slug));
const tripList = tripEntries.filter(entry => !noteSlugs.has(entry.slug));

export function NotesSection() {
  // 首页 Trip 卡片也跟随设置实时更新（每个行程独立读取）
  const [settingsMap, setSettingsMap] = useState<Record<string, TripSettings>>({});

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      tripList.map(entry =>
        // 与地图打卡共用同一次请求（并发去重 + 30s 缓存）
        cachedFetch<{ success?: boolean; settings?: TripSettings }>(
          `/api/trips/${entry.slug}/settings`,
        )
          .then(
            (result: { success?: boolean; settings?: TripSettings }) =>
              [entry.slug, result.success && result.settings ? result.settings : {}] as const,
          )
          .catch(() => [entry.slug, {}] as const),
      ),
    ).then(pairs => {
      if (!cancelled) setSettingsMap(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const tripCarouselEntries = useMemo<CarouselEntry[]>(
    () =>
      tripList.map((entry, index) => {
        const trip = applyTripSettings(entry.trip, settingsMap[entry.slug] ?? {});
        return {
          date: trip.date,
          photo: {
            // Photo.id 仅作 React key；取负值避免与游记的 order（正整数）重复
            id: -(index + 1),
            title: trip.title,
            location: trip.destination || '',
            date: formatTripDate(trip.date),
            image_url: tripImageUrl(trip.cover),
            url: `/trips/${trip.slug}`,
          },
        };
      }),
    [settingsMap],
  );

  const photos = useMemo<Photo[]>(
    () =>
      [
        ...tripCarouselEntries,
        ...notesIndex.map(note => ({
          date: note.date,
          photo: {
            id: note.order,
            title: note.title,
            location: note.destination,
            date: formatNoteDate(note.date),
            image_url: note.cover,
            url: `/notes/${note.slug}`,
          },
        })),
      ]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5)
        .map(entry => entry.photo),
    [tripCarouselEntries],
  );

  return (
    <div id="notes">
      <PhotoCarousel
        photos={photos}
        hrefBuilder={(photo) => photo.url}
        // 轮播展示宽度约 900px：走图片代理的 900px 稿，避免直接下发原图（单张可达 1MB）
        imageSrcBuilder={(photo) => sizedImageUrl(photo.image_url, 900)}
      />
    </div>
  );
}
