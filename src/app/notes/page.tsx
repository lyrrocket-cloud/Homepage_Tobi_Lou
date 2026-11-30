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
      <div className="max-w-7xl mx-auto">
        <header className="mb-10 animate-section-in">
          <h1 className="text-4xl md:text-5xl font-bold text-[#CEA472]">游记集</h1>
          <p className="mt-4 max-w-2xl text-[#FFFFFF]/50 leading-relaxed">
            那些走过的路、见过的风景，都写在这里。
          </p>
          <p className="mt-2 text-sm text-[#FFFFFF]/30">共 {notes.length} 篇</p>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 photo-grid-fade">
          {notes.map((note, index) => (
            <NoteCard key={note.slug} note={note} priority={index < 4} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
