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
      className="photo-card group block border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden"
      style={{ ['--pc-delay' as string]: `${index * 40}ms` }}
    >
      <div className="relative aspect-[4/3] overflow-hidden">
        <Image
          src={note.cover}
          alt={note.title}
          fill
          priority={priority}
          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover group-hover:scale-110 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        <div className="absolute bottom-0 left-0 right-0 p-4 translate-y-full group-hover:translate-y-0 transition-transform duration-500">
          <h3 className="text-white font-bold text-lg line-clamp-2">{note.title}</h3>
        </div>
      </div>
      <div className="p-4 bg-gradient-to-r from-black/60 to-black/40">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div className="flex items-center gap-2 text-sm text-white/80">
            <MapPin className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
            <span className="line-clamp-1">{note.destination}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-white/60">
            <Calendar className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
            <span>{formatNoteDate(note.date)}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
