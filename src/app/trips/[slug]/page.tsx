import { TripPageClient } from '@/components/trip-page-client';
import { readTripSettings } from '@/lib/trip-settings-server';
import { readTripGps, readTripTrack } from '@/lib/trip-gps-server';
import { tripsBySlug } from '@/lib/trips-generated';

// 设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

export default async function TripSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const trip = tripsBySlug[slug];

  if (!trip) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[#CEA472]/60">
        未找到该行程
      </div>
    );
  }

  const [settings, gps, track] = await Promise.all([
    readTripSettings(slug),
    readTripGps(slug),
    readTripTrack(slug),
  ]);
  return <TripPageClient trip={trip} initialSettings={settings} gps={gps} track={track} />;
}
