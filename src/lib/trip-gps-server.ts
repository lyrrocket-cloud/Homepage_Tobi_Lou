import { promises as fs } from 'fs';
import path from 'path';
import type { TripGpsData } from './trip-gps';

export async function readTripGps(slug: string): Promise<TripGpsData | null> {
  try {
    const file = path.join(process.cwd(), 'data', 'trips', slug, 'gps.json');
    return JSON.parse(await fs.readFile(file, 'utf8')) as TripGpsData;
  } catch {
    return null;
  }
}
