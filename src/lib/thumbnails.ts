import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { getStorageRoot, readLocalFile } from '@/lib/storage';

export const ALLOWED_WIDTHS = [400, 900, 1600];

export const WIDTH_QUALITY: Record<number, number> = {
  400: 68,
  900: 68,
  1600: 76,
};

const WARM_WIDTHS = [400, 900, 1600];

/**
 * 缩略图缓存路径 —— 放在 <DATA_STORAGE_PATH>/.thumbs/ 下。
 * storage.ts 的 resolveKey 允许 .thumbs 前缀绕过扩展名白名单。
 */
function cachePathFor(key: string, width: number): string {
  const hash = createHash('sha1').update(key).digest('hex').slice(0, 16);
  const quality = WIDTH_QUALITY[width] ?? 78;
  return path.join(getStorageRoot(), '.thumbs', `${hash}-w${width}-q${quality}.webp`);
}

export async function getThumbnail(key: string, width: number): Promise<Buffer> {
  const cachePath = cachePathFor(key, width);

  try {
    return await fs.readFile(cachePath);
  } catch { /* miss */ }

  const quality = WIDTH_QUALITY[width] ?? 78;
  const source = await readLocalFile(key);
  const buffer = await sharp(source)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality })
    .toBuffer();

  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  await fs.writeFile(cachePath, buffer);
  return buffer;
}

export async function prewarmThumbnails(key: string): Promise<void> {
  await Promise.all(
    WARM_WIDTHS.map((w) => getThumbnail(key, w).catch(() => undefined)),
  );
}
