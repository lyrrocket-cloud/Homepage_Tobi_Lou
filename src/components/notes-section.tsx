import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';

const notesPhotos: Photo[] = notesIndex.slice(0, 3).map((note) => ({
  id: note.order,
  title: note.title,
  location: note.destination,
  date: formatNoteDate(note.date),
  image_url: note.cover,
  url: `/notes/${note.slug}`,
}));

// Trip 入口卡 — 格式与游记卡完全相同，PhotoCarousel 渲染逻辑一致
const tripPhoto: Photo = {
  id: 9999,
  title: '广东香港 · 五日漫游',
  location: 'Trip Gallery · 地图联动展示',
  date: '2026-10',
  image_url: '/api/image/trips%2Fguangdong-hk%2F001.webp',
  url: '/trips/guangdong-hk',
};

const photos: Photo[] = [tripPhoto, ...notesPhotos];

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
