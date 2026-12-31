import type { Metadata } from 'next';
import { notes } from '@/lib/notes';
import { CollectionSubnav } from '@/components/collection-subnav';
import { OverviewCard } from '@/components/overview-card';
import { applyTripSettings, tripImageUrl } from '@/lib/trip-settings';
import { readTripSettings } from '@/lib/trip-settings-server';
import { tripEntries } from '@/lib/trips-generated';
import { CONTENT_SHELL_CLASS } from '@/lib/layout-widths';

export const metadata: Metadata = {
  title: '旅行集',
  description: '那些走过的路、见过的风景，都写在这里。',
};

// 封面/标题等设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

type Item = {
  href: string;
  title: string;
  cover: string;
  yearMonth: string;
  place?: string;
};

const compact = (date?: string) => (date ? date.slice(0, 7).replace('-', '·') : '');

export default async function NotesPage() {
  // 行程卡片由 src/content/trips/*.json 自动派生；已有同名游记的行程不重复展示
  const noteSlugs = new Set(notes.map(note => note.slug));
  const trips = await Promise.all(
    tripEntries
      .filter(entry => !noteSlugs.has(entry.slug))
      .map(entry =>
        readTripSettings(entry.slug).then(settings => applyTripSettings(entry.trip, settings)),
      ),
  );

  const items: Item[] = [
    ...trips.map(trip => ({
      href: `/trips/${trip.slug}`,
      title: trip.title,
      cover: tripImageUrl(trip.cover),
      yearMonth: compact(trip.date),
      place: trip.destination,
    })),
    ...notes.map(note => ({
      href: `/notes/${note.slug}`,
      title: note.title,
      cover: note.cover,
      yearMonth: compact(note.date),
      place: note.destination,
    })),
  ];

  const split = (count: number) => {
    const cols: Item[][] = Array.from({ length: count }, () => []);
    items.forEach((item, i) => cols[i % count].push(item));
    return cols;
  };

  return (
    <main className="relative z-10 min-h-screen pt-14 pb-24">
      <div className={`${CONTENT_SHELL_CLASS}`}>
        <CollectionSubnav current="notes" />
        <div className="photo-grid-fade">
          <div className="mt-4 grid grid-cols-2 gap-3 md:hidden">
            {split(2).map((col, ci) => (
              <div key={ci} className="flex flex-col gap-3">
                {col.map((item, ri) => (
                  <OverviewCard
                    key={item.href}
                    {...item}
                    tall={(ri + ci) % 2 === 0}
                    index={ri * 2 + ci}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="mt-6 hidden gap-6 md:grid md:grid-cols-3">
            {split(3).map((col, ci) => (
              <div key={ci} className="flex flex-col gap-6">
                {col.map((item, ri) => (
                  <OverviewCard
                    key={item.href}
                    {...item}
                    tall={(ri + ci) % 2 === 0}
                    index={ri * 3 + ci}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
