import Image from 'next/image';
import Link from 'next/link';
import { MapPin, Calendar } from 'lucide-react';
import type { NoteMeta } from '@/lib/notes-index';
import { formatNoteDate } from '@/lib/notes-index';

interface NoteCardProps {
  note: NoteMeta;
  priority?: boolean;
}

export function NoteCard({ note, priority = false }: NoteCardProps) {
  return (
    <Link href={`/notes/${note.slug}`} className="group block">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-[#CEA472]/20 bg-white/5">
        <Image
          src={note.cover}
          alt={note.title}
          width={note.coverWidth}
          height={note.coverHeight}
          priority={priority}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" />
      </div>
      <div className="pt-4">
        <h3 className="text-lg font-semibold text-white transition-colors group-hover:text-[#CEA472] line-clamp-2">
          {note.title}
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#FFFFFF]/50">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#CEA472]" />
            {note.destination}
          </span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-[#CEA472]" />
            {formatNoteDate(note.date)}
          </span>
        </div>
      </div>
    </Link>
  );
}
