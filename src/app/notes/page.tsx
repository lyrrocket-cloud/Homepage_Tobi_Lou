import Link from 'next/link';
import type { Metadata } from 'next';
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
        {/* Trip Gallery 入口（和 NoteCard 同一层级） */}
        <Link
          href="/trips/guangdong-hk"
          className="block mb-6 rounded-xl overflow-hidden group"
        >
          <div className="relative h-56 sm:h-64 md:h-72">
            <img
              src="/api/image/trips%2Fguangdong-hk%2F001.webp"
              alt="广东香港 Trip Gallery"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
            <div className="absolute inset-0 p-6 md:p-8 flex flex-col justify-end">
              <div className="flex items-center gap-2 text-[#CEA472] text-[10px] tracking-[0.3em] uppercase mb-2">
                <span>Trip Gallery</span>
                <span className="w-6 h-[1px] bg-[#CEA472]/50" />
                <span>Map-driven Slideshow</span>
              </div>
              <h2 className="text-3xl md:text-4xl font-bold text-white mb-1">
                广东香港 · 五日漫游
              </h2>
              <p className="text-white/60 text-sm mb-2">
                114 photos · 5 days · scroll-driven map marker + Day slideshow
              </p>
              <div className="text-[#CEA472] text-sm font-medium">
                进入 Trip 页 →
              </div>
            </div>
            <div className="absolute top-4 right-4 bg-[#CEA472] text-[#0a0a0f] text-[10px] font-bold tracking-wider px-2 py-1 rounded">
              NEW · 2026-10
            </div>
          </div>
        </Link>

        <div className="space-y-4 sm:space-y-6 photo-grid-fade">
          {notes.map((note, index) => (
            <NoteCard key={note.slug} note={note} priority={index < 3} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
