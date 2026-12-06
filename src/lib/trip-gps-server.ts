import { promises as fs } from 'fs';
import path from 'path';
import type { TripGpsData, TripTrackData } from './trip-gps';

export async function readTripGps(slug: string): Promise<TripGpsData | null> {
  try {
    const file = path.join(process.cwd(), 'data', 'trips', slug, 'gps.json');
    return JSON.parse(await fs.readFile(file, 'utf8')) as TripGpsData;
  } catch {
    return null;
  }
}

export async function readTripTrack(slug: string, name = 'track-day5.json'): Promise<TripTrackData | null> {
  try {
    const file = path.join(process.cwd(), 'data', 'trips', slug, name);
    return JSON.parse(await fs.readFile(file, 'utf8')) as TripTrackData;
  } catch {
    return null;
  }
}
