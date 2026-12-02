import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Settings, MapPin, Calendar } from 'lucide-react';
import { notes } from '@/lib/notes';
import { NoteCard } from '@/components/note-card';

export const metadata: Metadata = {
  title: '游记集 | Tobi Lou',
  description: '那些走过的路、见过的风景，都写在这里。',
};

export default function NotesPage() {
  return (
    <main className="relative z-10 min-h-screen pt-28 pb-24 px-4">
      <div className="max-w-5xl mx-auto">
        {/* 管理按钮 */}
        <div className="flex justify-end mb-4">
          <Link
            href="/admin/trips/guangdong-hk"
            className="inline-flex items-center gap-2 border border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472] transition-colors rounded-md p-2"
            aria-label="管理 Trip"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>

        <div className="space-y-4 sm:space-y-6 photo-grid-fade">
          {/* Trip Gallery 在游记列表里作为第一项，和 NoteCard 间距一致 */}
          <Link
            href="/trips/guangdong-hk"
            className="photo-card group border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden flex flex-col sm:flex-row"
          >
            <div className="relative w-full h-44 sm:w-72 md:w-80 sm:h-auto shrink-0 overflow-hidden bg-black/40">
              <Image
                src="/api/image/trips%2Fguangdong-hk%2F001.webp"
                alt="广东香港 Trip Gallery"
                fill
                sizes="(max-width: 640px) 100vw, 320px"
                className="object-cover group-hover:scale-110 transition-transform duration-700"
              />
            </div>
            <div className="flex-1 p-5 md:p-6 bg-gradient-to-r from-black/60 to-black/40 flex flex-col justify-center">
              <h3 className="text-xl md:text-2xl font-bold text-white group-hover:text-[#CEA472] transition-colors line-clamp-2">
                广东香港 · 五日漫游
              </h3>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/60">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#CEA472]" />
                  Shenzhen · Hong Kong
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#CEA472]" />
                  2026-10
                </span>
              </div>
            </div>
          </Link>
          {notes.map((note, index) => (
            <NoteCard key={note.slug} note={note} priority={index < 3} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
