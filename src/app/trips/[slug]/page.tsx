import { TripPageClient } from '@/components/trip-page-client';
import { readTripSettings } from '@/lib/trip-settings-server';
import { readTripGps, readTripTrack } from '@/lib/trip-gps-server';
import { tripsBySlug } from '@/lib/trips-generated';

// 设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

const TRIP_VIEWS = ['photos', 'videos', 'activities'] as const;
type TripView = (typeof TRIP_VIEWS)[number];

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
