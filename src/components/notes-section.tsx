import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { notesIndex } from '@/lib/notes-index';
import { NoteCard } from '@/components/note-card';

export function NotesSection() {
  return (
    <section id="notes" className="relative py-20 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-10 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-[#CEA472]">游记集</h2>
            <p className="mt-3 text-[#FFFFFF]/50">把路上的故事，留在这里</p>
          </div>
          <Link
            href="/notes"
            className="group inline-flex items-center gap-1 text-sm font-medium text-[#FFFFFF]/60 hover:text-[#CEA472] transition-colors"
          >
            全部游记
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {notesIndex.slice(0, 6).map((note) => (
            <NoteCard key={note.slug} note={note} />
          ))}
        </div>
      </div>
    </section>
  );
}
