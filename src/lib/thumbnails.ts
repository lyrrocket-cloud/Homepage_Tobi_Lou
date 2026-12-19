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

  // 源图本身已是 WebP 且宽度没超过目标：直接透传原字节。
  // 再走一次 .webp({ quality }) 只是有损重编码（降质 + 白耗 CPU），字节完全没必要变化。
  // 仅当无需旋转（orientation 为 1 或缺省）时才透传，避免横竖颠倒。
  const metadata = await sharp(source).metadata();
  const upright = metadata.orientation === undefined || metadata.orientation === 1;
  if (
    metadata.format === 'webp' &&
    upright &&
    typeof metadata.width === 'number' &&
    metadata.width <= width
  ) {
    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(cachePath, source);
    return source;
  }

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
