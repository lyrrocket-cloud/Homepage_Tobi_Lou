import type { Metadata } from 'next';
import { promises as fs } from 'fs';
import path from 'path';
import { VideoCollection, type VideoItemPayload } from './videos-page-client';
import { getStorageRoot } from '@/lib/storage';
import { applyTripSettings, tripImageUrl } from '@/lib/trip-settings';
import { readTripSettings } from '@/lib/trip-settings-server';
import { tripEntries } from '@/lib/trips-generated';

export const metadata: Metadata = {
  title: '旅行集 · 视频',
  description: '旅行影像与短片合集。',
};

// 视频清单保存在 data/trips/<slug>/videos.json 下，需按请求读取
export const dynamic = 'force-dynamic';

const SLUG_RE = /^[A-Za-z0-9_-]{1,64}$/;

interface TripVideoEntry {
  bvid?: unknown;
  title?: unknown;
  short?: unknown;
  cover?: unknown;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// 读取单个行程的视频清单；文件缺失 / 解析失败都视作该行程没有视频
async function readTripVideos(slug: string): Promise<TripVideoEntry[]> {
  if (!SLUG_RE.test(slug)) return [];

  const file = path.join(path.resolve(getStorageRoot()), 'trips', slug, 'videos.json');
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8')) as { videos?: unknown };
    return Array.isArray(parsed.videos) ? (parsed.videos as TripVideoEntry[]) : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('[Trip Videos] read failed:', error);
    }
    return [];
  }
}

export default async function VideosPage() {
  // 数据全部从旅行集派生：新增行程 / 新增视频后自动出现
  const derived = await Promise.all(
    tripEntries.map(async entry => {
      const [settings, videos] = await Promise.all([
        readTripSettings(entry.slug),
        readTripVideos(entry.slug),
      ]);
      return { entry, settings, videos };
    }),
  );

  const items: VideoItemPayload[] = [];

  for (const { entry, settings, videos } of derived) {
    const trip = applyTripSettings(entry.trip, settings);
    const startDate = settings.startDate || trip.days[0]?.date || trip.date || '';
    const date = startDate.slice(0, 7);
    const year = Number(date.slice(0, 4));
    // 存储 key → 图片代理 URL，作为视频封面的兜底
    const tripCover = tripImageUrl(trip.cover);

    videos.forEach((video, index) => {
      const bvid = asText(video.bvid);
      // 标题缺失时退回短标题，两者都没有的条目跳过
      const title = asText(video.title) || asText(video.short);
      if (!bvid || !title) return;

      items.push({
        key: `${entry.slug}-${bvid}-${index}`,
        slug: entry.slug,
        tripTitle: trip.title,
        title,
        cover: asText(video.cover),
        tripCover,
        date,
        year: Number.isInteger(year) && year > 0 ? year : 0,
        category: settings.category || '',
      });
    });
  }

  // 与照片页同一套排序：年份降序 → 同年内按行程起始月份降序；同行程保持视频清单顺序
  items.sort((a, b) => (b.year - a.year) || b.date.localeCompare(a.date));

  return <VideoCollection items={items} />;
}
