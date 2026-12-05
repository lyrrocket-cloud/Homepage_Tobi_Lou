import { promises as fs } from 'fs';
import path from 'path';
import { getStorageRoot } from '@/lib/storage';
import { sanitizeTripSettings, type TripSettings } from '@/lib/trip-settings';

const SLUG_RE = /^[A-Za-z0-9_-]{1,64}$/;

function tripDir(slug: string): string {
  return path.join(path.resolve(getStorageRoot()), 'trips', slug);
}

export function tripSettingsFile(slug: string): string {
  return path.join(tripDir(slug), 'settings.json');
}

function legacyCoversFile(slug: string): string {
  return path.join(tripDir(slug), 'covers.json');
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

// 读取设置；旧版 covers.json 自动兼容为 { covers }
export async function readTripSettings(slug: string): Promise<TripSettings> {
  if (!SLUG_RE.test(slug)) return {};

  try {
    return sanitizeTripSettings(await readJson(tripSettingsFile(slug)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('[Trip Settings] read failed:', error);
      return {};
    }
  }

  try {
    const legacy = await readJson(legacyCoversFile(slug));
    return sanitizeTripSettings({ covers: legacy });
  } catch {
    return {};
  }
}

// 原子写入设置，并清理旧版 covers.json
export async function writeTripSettings(slug: string, input: unknown): Promise<TripSettings> {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid slug');

  const settings = sanitizeTripSettings(input);
  const file = tripSettingsFile(slug);
  const temp = `${file}.tmp`;

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temp, JSON.stringify(settings, null, 2), 'utf8');
  await fs.rename(temp, file);
  await fs.unlink(legacyCoversFile(slug)).catch(() => {});

  return settings;
}
