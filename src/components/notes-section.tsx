import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';

interface CarouselEntry {
  date: string;
  photo: Photo;
}

// Trip 精选：与旅行集列表首项保持一致
const trip: CarouselEntry = {
  date: '2026-10',
  photo: {
    id: 0,
    title: '潮汕 香港',
    location: 'Shenzhen · Hong Kong',
    date: '2026年10月',
    image_url: '/api/image/trips%2Fguangdong-hk%2F001.webp',
    url: '/trips/guangdong-hk',
  },
};

const photos: Photo[] = [
  trip,
  ...notesIndex.map((note) => ({
    date: note.date,
    photo: {
      id: note.order,
      title: note.title,
      location: note.destination,
      date: formatNoteDate(note.date),
      image_url: note.cover,
      url: `/notes/${note.slug}`,
    },
  })),
]
  .sort((a, b) => b.date.localeCompare(a.date))
  .slice(0, 5)
  .map((entry) => entry.photo);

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
