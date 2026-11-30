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
        <div className="space-y-4 sm:space-y-6 photo-grid-fade">
          {notes.map((note, index) => (
            <NoteCard key={note.slug} note={note} priority={index < 3} index={index} />
          ))}
        </div>
      </div>
    </main>
  );
}
