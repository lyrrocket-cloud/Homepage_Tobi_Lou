import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';

const photos: Photo[] = notesIndex.map((note) => ({
  id: note.order,
  title: note.title,
  location: note.destination,
  date: formatNoteDate(note.date),
  image_url: note.cover,
  url: `/notes/${note.slug}`,
}));

export function NotesSection() {
  return (
    <section id="notes" className="relative py-12">
      <div className="max-w-7xl mx-auto px-4 mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl md:text-4xl font-bold text-[#CEA472]">游记集</h2>
          <p className="mt-2 text-[#FFFFFF]/50">把路上的故事，留在这里</p>
        </div>
        <Link
          href="/notes"
          className="group inline-flex items-center gap-1 text-sm font-medium text-[#FFFFFF]/60 hover:text-[#CEA472] transition-colors"
        >
          全部游记
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>

      <PhotoCarousel
        photos={photos}
        hrefBuilder={(photo) => photo.url}
        imageSrcBuilder={(photo) => photo.image_url}
      />
    </section>
  );
}
