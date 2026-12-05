'use client';

import { useEffect, useMemo, useState } from 'react';
import { notesIndex, formatNoteDate } from '@/lib/notes-index';
import { PhotoCarousel, type Photo } from '@/components/photo-carousel';
import type { TripData } from '@/lib/trips';
import { formatTripDate } from '@/lib/trips';
import {
  applyTripSettings,
  tripImageUrl,
  type TripSettings,
} from '@/lib/trip-settings';
import csHkData from '@/content/trips/202610CSHK.json';

interface CarouselEntry {
  date: string;
  photo: Photo;
}

const tripData = csHkData as unknown as TripData;

export function NotesSection() {
  // 首页的 Trip 卡片也跟随设置实时更新
  const [settings, setSettings] = useState<TripSettings>({});

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/trips/${tripData.slug}/settings`)
      .then(res => res.json())
      .then((result: { success?: boolean; settings?: TripSettings }) => {
        if (!cancelled && result.success && result.settings) setSettings(result.settings);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const tripEntry = useMemo<CarouselEntry>(() => {
    const trip = applyTripSettings(tripData, settings);
    return {
      date: trip.date,
      photo: {
        id: 0,
        title: trip.title,
        location: trip.destination || '',
        date: formatTripDate(trip.date),
        image_url: tripImageUrl(trip.cover),
        url: `/trips/${trip.slug}`,
      },
    };
  }, [settings]);

  const photos = useMemo<Photo[]>(
    () =>
      [tripEntry, ...notesIndex.map(note => ({
        date: note.date,
        photo: {
          id: note.order,
          title: note.title,
          location: note.destination,
          date: formatNoteDate(note.date),
          image_url: note.cover,
          url: `/notes/${note.slug}`,
        },
      }))]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5)
        .map(entry => entry.photo),
    [tripEntry],
  );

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
