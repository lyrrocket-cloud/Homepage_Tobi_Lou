import { promises as fs } from 'fs';
import path from 'path';
import type { TripGpsData, TripTrackData, TripTrackFeature } from './trip-gps';

export async function readTripGps(slug: string): Promise<TripGpsData | null> {
  try {
    const file = path.join(process.cwd(), 'data', 'trips', slug, 'gps.json');
    return JSON.parse(await fs.readFile(file, 'utf8')) as TripGpsData;
  } catch {
    return null;
  }
}

// 读取该行程所有 track-dayN.json，合并成一个 FeatureCollection；
// 每个 Feature 的 properties.day 决定它属于哪一天，由活动页按天筛选绘制。
export async function readTripTrack(slug: string): Promise<TripTrackData | null> {
  try {
    const dir = path.join(process.cwd(), 'data', 'trips', slug);
    const files = (await fs.readdir(dir))
      .filter(name => /^track-day\d+\.json$/.test(name))
      .sort((a, b) => {
        const day = (name: string) => Number(name.match(/track-day(\d+)\.json/)?.[1] ?? 0);
        return day(a) - day(b);
      });
    if (!files.length) return null;

    const features: TripTrackFeature[] = [];
    for (const file of files) {
      const data = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) as TripTrackData;
      if (Array.isArray(data.features)) features.push(...data.features);
    }
    if (!features.length) return null;
    return { type: 'FeatureCollection', name: 'tracks', features };
  } catch {
    return null;
  }
}
