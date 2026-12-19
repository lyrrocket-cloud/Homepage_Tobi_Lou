import type { Metadata } from 'next';
import { TripPageClient } from '@/components/trip-page-client';
import { readTripSettings } from '@/lib/trip-settings-server';
import { readTripGps, readTripTrack } from '@/lib/trip-gps-server';
import { tripsBySlug } from '@/lib/trips-generated';
import { tripImageUrl } from '@/lib/trip-settings';

// 设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

const TRIP_VIEWS = ['photos', 'videos', 'activities'] as const;
type TripView = (typeof TRIP_VIEWS)[number];

const SITE_URL = 'https://tobilou.top';

// 起止日期形如 2026.10.02；缺失时退回行程月份（2026年10月）
function formatTripRange(startDate?: string, endDate?: string, month?: string): string {
  const start = startDate?.replace(/-/g, '.');
  const end = endDate?.replace(/-/g, '.');
  if (start && end) return start === end ? start : `${start} – ${end}`;
  if (start) return start;
  const [year, monthPart] = (month || '').split('-');
  if (year && monthPart) return `${year}年${Number(monthPart)}月`;
  return '';
}

// 分享卡片用 1600 宽缩略图，避免抓原图（/api/image 已支持 w 参数）
function ogImageUrl(cover: string): string {
  const url = new URL(tripImageUrl(cover), SITE_URL);
  url.searchParams.set('w', '1600');
  return url.toString();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const trip = tripsBySlug[slug];
  if (!trip) return { title: '行程' };

  const settings = await readTripSettings(slug);
  const title = settings.title || trip.title;
  const location = settings.location || trip.destination;
  const range = formatTripRange(
    settings.startDate || trip.days[0]?.date,
    settings.endDate || trip.days[trip.days.length - 1]?.date,
    trip.date,
  );
  const description = [location, range].filter(Boolean).join(' · ');
  const cover = settings.mainCover || trip.cover;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      ...(cover ? { images: [ogImageUrl(cover)] } : {}),
    },
  };
}

export default async function TripSlugPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const trip = tripsBySlug[slug];

  if (!trip) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[#CEA472]/60">
        未找到该行程
      </div>
    );
  }

  // 支持 /trips/<slug>?view=photos 直达对应视图（默认照片）
  const viewParam = Array.isArray(query.view) ? query.view[0] : query.view;
  const initialTab: TripView = TRIP_VIEWS.includes(viewParam as TripView)
    ? (viewParam as TripView)
    : 'photos';

  const [settings, gps, track] = await Promise.all([
    readTripSettings(slug),
    readTripGps(slug),
    readTripTrack(slug),
  ]);
  return (
    <TripPageClient
      trip={trip}
      initialSettings={settings}
      initialTab={initialTab}
      gps={gps}
      track={track}
    />
  );
}
