import { TripPageClient } from '@/components/trip-page-client';
import type { TripData } from '@/lib/trips';
import icelandData from '@/content/trips/iceland.json';
import guangdongHkData from '@/content/trips/guangdong-hk.json';

const trips: Record<string, TripData> = {
  iceland: icelandData as unknown as TripData,
  'guangdong-hk': guangdongHkData as unknown as TripData,
};

export function generateStaticParams() {
  return Object.keys(trips).map((slug) => ({ slug }));
}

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

  return <TripPageClient trip={trip} />;
}
