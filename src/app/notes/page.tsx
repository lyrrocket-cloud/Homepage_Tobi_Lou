import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { MapPin, Calendar } from 'lucide-react';
import { notes } from '@/lib/notes';
import { NoteCard } from '@/components/note-card';
import { CollectionSubnav } from '@/components/collection-subnav';
import { applyTripSettings, tripImageUrl } from '@/lib/trip-settings';
import { sizedImageUrl } from '@/lib/image-url';
import { readTripSettings } from '@/lib/trip-settings-server';
import { tripEntries } from '@/lib/trips-generated';
import { CONTENT_MAX_WIDTH_CLASS } from '@/lib/layout-widths';

export const metadata: Metadata = {
  title: '旅行集',
  description: '那些走过的路、见过的风景，都写在这里。',
};

// 封面/标题等设置保存在 data/ 下，需按请求读取
export const dynamic = 'force-dynamic';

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

  return (
    <main className="relative z-10 min-h-screen pt-28 pb-24 px-4">
      <div className={`${CONTENT_MAX_WIDTH_CLASS} mx-auto`}>
        <div className="mb-6">
          <CollectionSubnav current="notes" />
        </div>
        <div className="space-y-4 sm:space-y-6 photo-grid-fade">
          {/* Trip Gallery 在游记列表里作为第一项，和 NoteCard 间距一致 */}
          {trips.map((trip, index) => (
            <Link
              key={trip.slug}
              href={`/trips/${trip.slug}`}
              className="photo-card group border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden flex flex-col sm:flex-row"
              style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
            >
              <div className="relative w-full h-44 sm:w-72 md:w-80 sm:h-auto shrink-0 overflow-hidden bg-black/40">
                <Image
                  src={sizedImageUrl(tripImageUrl(trip.cover), 400)}
                  alt={trip.title}
                  fill
                  sizes="(max-width: 640px) 100vw, 320px"
                  className="object-cover group-hover:scale-110 transition-transform duration-700"
                />
              </div>
              <div className="flex-1 p-5 md:p-6 bg-gradient-to-r from-black/60 to-black/40 flex flex-col justify-center">
                <h3 className="text-xl md:text-2xl font-bold text-white group-hover:text-[#CEA472] transition-colors line-clamp-2">
                  {trip.title}
                </h3>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/60">
                  {trip.destination && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#CEA472]" />
                      {trip.destination}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#CEA472]" />
                    {trip.date}
                  </span>
                </div>
              </div>
            </Link>
          ))}
          {notes.map((note, index) => (
            <NoteCard key={note.slug} note={note} priority={index < 3} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
