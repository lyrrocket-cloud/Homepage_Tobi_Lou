import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Calendar } from 'lucide-react';
import type { NoteMeta } from '@/lib/notes-index';
import { formatNoteDate } from '@/lib/notes-index';

interface NoteCardProps {
  note: NoteMeta;
  priority?: boolean;
  index?: number;
}

export function NoteCard({ note, priority = false, index = 0 }: NoteCardProps) {
  return (
    <Link
      href={`/notes/${note.slug}`}
      className="photo-card group border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden flex flex-col sm:flex-row"
      style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
    >
      <div className="relative w-full h-44 sm:w-72 md:w-80 sm:h-auto shrink-0 overflow-hidden bg-black/40">
        <Image
          src={note.cover}
          alt={note.title}
          fill
          priority={priority}
          sizes="(max-width: 640px) 100vw, 320px"
          className="object-cover group-hover:scale-110 transition-transform duration-700"
        />
      </div>
      <div className="flex-1 p-5 md:p-6 bg-gradient-to-r from-black/60 to-black/40 flex flex-col justify-center">
        <h3 className="text-xl md:text-2xl font-bold text-white group-hover:text-[#CEA472] transition-colors line-clamp-2">
          {note.title}
        </h3>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/60">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#CEA472]" />
            {note.destination}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#CEA472]" />
            {formatNoteDate(note.date)}
          </span>
        </div>
        {note.summary ? (
          <p className="mt-3 text-sm leading-6 text-white/45 line-clamp-2">{note.summary}</p>
        ) : null}
      </div>
    </Link>
  );
}
