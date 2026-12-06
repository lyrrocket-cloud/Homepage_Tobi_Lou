import { TripPageClient } from '@/components/trip-page-client';
import type { TripData } from '@/lib/trips';
import { readTripSettings } from '@/lib/trip-settings-server';
import { readTripGps, readTripTrack } from '@/lib/trip-gps-server';
import icelandData from '@/content/trips/iceland.json';
import csHkData from '@/content/trips/202610CSHK.json';
import dlData from '@/content/trips/202610DL.json';

const trips: Record<string, TripData> = {
  iceland: icelandData as unknown as TripData,
  '202610CSHK': csHkData as unknown as TripData,
  '202610DL': dlData as unknown as TripData,
};

// 设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

export default async function TripSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const trip = trips[slug];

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
