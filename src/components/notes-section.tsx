import Link from 'next/link';
import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';

const photos: Photo[] = notesIndex.slice(0, 3).map((note) => ({
  id: note.order,
  title: note.title,
  location: note.destination,
  date: formatNoteDate(note.date),
  image_url: note.cover,
  url: `/notes/${note.slug}`,
}));

export function NotesSection() {
  return (
    <div id="notes">
      {/* 旅行展示 Banner */}
      <Link
        href="/trips/guangdong-hk"
        className="group block relative mb-8 rounded-xl overflow-hidden border border-[#CEA472]/20 hover:border-[#CEA472]/40 transition-all"
      >
        <div className="relative h-48 md:h-64">
          <img
            src="/api/image/trips%2Fguangdong-hk%2F001.webp"
            alt="广东香港 · 2026-10"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
          <div className="absolute inset-0 p-6 md:p-8 flex flex-col justify-end">
            <div className="text-[#CEA472] text-[10px] tracking-[0.3em] uppercase mb-2">
              Trip Gallery · 旅行展示
            </div>
            <h3 className="text-2xl md:text-3xl font-bold text-white mb-1">
              广东香港 · 2026-10
            </h3>
            <p className="text-white/60 text-sm mb-3">
              114 photos · 5 days · 深圳 → 香港
            </p>
            <div className="inline-flex items-center gap-2 text-[#CEA472] text-sm font-medium">
              进入 Trip 页面 →
            </div>
          </div>
          <div className="absolute top-4 right-4 bg-[#CEA472] text-[#0a0a0f] text-[10px] font-bold tracking-wider px-2 py-1 rounded">
            NEW
          </div>
        </div>
      </Link>

      {/* 游记集轮播 */}
      <PhotoCarousel
        photos={photos}
        hrefBuilder={(photo) => photo.url}
        imageSrcBuilder={(photo) => photo.image_url}
      />
    </div>
  );
}
