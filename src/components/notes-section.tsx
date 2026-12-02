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
      <PhotoCarousel
        photos={photos}
        hrefBuilder={(photo) => photo.url}
        imageSrcBuilder={(photo) => photo.image_url}
      />
    </div>
  );
}
