#!/usr/bin/env node
// 行程照片导入：原图 → webp、缩略图、按拍摄日期分 Day、dHash 校验、manifest。
// 注意：Lightroom 导出的 JPG 通常不带 GPS；真正位置在原片（ARW/HEIC/DNG）或 XMP sidecar。
// 用 --raw-dir 把原片目录写进 manifest，extract-gps.mjs 会据此映射回原片。
//
// 示例：
//   node .trae/skills/new-trip/scripts/import-photos.mjs \
//     --source "/Volumes/Raid0 8T/Photo/2026/2026-10 广东香港" \
//     --raw-dir "/Volumes/Raid0 8T/Raw Media/01 Raw Photos/2026/2026-10 广东香港" \
//     --dest "data/trips/guangdong-hk" \
//     --slug 202610CSHK \
//     --start-date 2026-10-02

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, IMAGE_EXTS, parseArgs, requireArg, printHelp, log, warn, fail,
  exists, listFilesRecursive, relKey, pad3, asDate, dateOnly, dateTimeLocal,
  daysBetween, readPhotoTime, dhashOfImage, hamming64, writeJson, writeThumbnails,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('行程照片导入', [
    '必填：',
    '  --source <dir>        导出照片文件夹（递归扫描；通常是 Lightroom 导出的 JPG）',
    '  --dest <dir>          输出目录，例如 data/trips/guangdong-hk',
    '  --slug <slug>         行程 slug，例如 202610CSHK',
    '可选：',
    '  --raw-dir <dir>       原片目录；写入 manifest.rawDir，供 GPS 提取映射回原片',
    '  --start-date <date>   Day 1 日期，YYYY-MM-DD；不传则按日期排序编号',
    '  --data-root <dir>     数据根目录，默认 data',
    '  --key-prefix <key>    存储 key 前缀，默认由 dest 相对 data-root 推导',
    '  --max-width <px>      长边最大宽度，默认 2560',
    '  --quality <n>         webp 质量，默认 82',
    '  --name-mode <mode>    seq（001.webp，默认）或 original',
    '  --max-distance <n>    已有 webp 的 dHash 最大汉明距离，默认 6',
    '  --force               覆盖已存在的 webp',
    '  --dry-run             只扫描与统计，不写文件',
    '  --no-thumbs           不预生成 .thumbs 缩略图缓存',
  ]);
  process.exit(0);
}

const sourceDir = path.resolve(ROOT, requireArg(args, 'source', '导出照片文件夹'));
const rawDir = args['raw-dir'] ? path.resolve(ROOT, String(args['raw-dir'])) : '';
const destArg = requireArg(args, 'dest', '例如 data/trips/guangdong-hk');
const slug = requireArg(args, 'slug', '例如 202610CSHK');
const dataRootAbs = path.resolve(ROOT, String(args['data-root'] || 'data'));
const destAbs = path.resolve(ROOT, destArg);
const startDate = String(args['start-date'] || '');
const maxWidth = Number(args['max-width'] || 2560);
const quality = Number(args.quality || 82);
const nameMode = String(args['name-mode'] || 'seq');
const maxDistance = Number(args['max-distance'] || 6);
const force = Boolean(args.force);
const dryRun = Boolean(args['dry-run']);
const noThumbs = Boolean(args['no-thumbs']);
const keyPrefix = String(args['key-prefix'] || relKey(destAbs, dataRootAbs));

if (!(await exists(sourceDir))) fail(`导出照片文件夹不存在：${sourceDir}`);
if (!['seq', 'original'].includes(nameMode)) fail(`--name-mode 只能是 seq 或 original`);

const allFiles = await listFilesRecursive(sourceDir);
const imageFiles = allFiles
  .filter(file => IMAGE_EXTS.has(path.extname(file).toLowerCase()))
  .sort((a, b) => a.localeCompare(b));

if (!imageFiles.length) fail(`没有在 ${sourceDir} 找到支持的照片格式`);

log(`\n扫描：${sourceDir}`);
log(`找到 ${imageFiles.length} 个候选图片，正在读取拍摄时间…`);

const rows = [];
for (const file of imageFiles) {
  const { time, source } = await readPhotoTime(file);
  rows.push({
    sourceFile: file,
    rawName: path.basename(file),
    time,
    timeSource: source,
  });
}
rows.sort((a, b) => {
  const ta = asDate(a.time)?.getTime() ?? 0;
  const tb = asDate(b.time)?.getTime() ?? 0;
  return ta - tb || a.rawName.localeCompare(b.rawName);
});

const uniqueDates = [...new Set(rows.map(row => dateOnly(row.time)).filter(Boolean))].sort();
const fallbackStart = startDate || uniqueDates[0] || dateOnly(new Date());
const dayForDate = date => {
  if (!date) return 1;
  const diff = daysBetween(fallbackStart, date);
  if (diff !== null) return diff + 1;
  const idx = uniqueDates.indexOf(date);
  return idx >= 0 ? idx + 1 : 1;
};

if (!dryRun) await fs.mkdir(destAbs, { recursive: true });

const photos = [];
const conflicts = [];
const skipped = [];
const hammingValues = [];

for (let i = 0; i < rows.length; i++) {
  const row = rows[i];
  const date = dateOnly(row.time);
  const day = dayForDate(date);
  const targetName = nameMode === 'seq'
    ? `${pad3(i + 1)}.webp`
    : `${row.rawName.replace(/[^A-Za-z0-9._-]+/g, '_')}.webp`;
  const targetAbs = path.join(destAbs, targetName);
  const key = `${keyPrefix}/${targetName}`;

  const record = {
    target: key,
    name: targetName,
    source: row.sourceFile,
    rawName: row.rawName,
    time: row.time,
    timeSource: row.timeSource,
    date,
    day,
    width: 0,
    height: 0,
    size: 0,
    dhash: { target: '', source: '', distance: null },
    reused: false,
  };

  try {
    let shouldWrite = true;
    if (!force && (await exists(targetAbs))) {
      const sourceHash = await dhashOfImage(row.sourceFile).catch(() => null);
      const targetHash = await dhashOfImage(targetAbs).catch(() => null);
      if (sourceHash && targetHash) {
        const distance = hamming64(sourceHash.bits, targetHash.bits);
        record.dhash = { target: targetHash.hex, source: sourceHash.hex, distance };
        hammingValues.push(distance);
        if (distance > maxDistance) {
          conflicts.push({ target: key, source: row.sourceFile, distance });
          shouldWrite = false;
        } else {
          shouldWrite = false;
          record.reused = true;
        }
      } else {
        conflicts.push({ target: key, source: row.sourceFile, distance: null, reason: 'dHash 计算失败' });
        shouldWrite = false;
      }
    }

    if (shouldWrite && !dryRun) {
      const sharp = (await import('sharp')).default;
      const tmp = `${targetAbs}.tmp-${process.pid}`;
      await sharp(row.sourceFile, { failOn: 'none' })
        .rotate()
        .resize({ width: maxWidth, withoutEnlargement: true })
        .webp({ quality })
        .toFile(tmp);
      await fs.rename(tmp, targetAbs);

      const sourceHash = await dhashOfImage(row.sourceFile).catch(() => null);
      const targetHash = await dhashOfImage(targetAbs).catch(() => null);
      if (sourceHash && targetHash) {
        const distance = hamming64(sourceHash.bits, targetHash.bits);
        record.dhash = { target: targetHash.hex, source: sourceHash.hex, distance };
        hammingValues.push(distance);
        if (distance > maxDistance) {
          conflicts.push({ target: key, source: row.sourceFile, distance });
        }
      }
    }

    if (!dryRun) {
      const stat = await fs.stat(targetAbs).catch(() => null);
      if (stat) record.size = stat.size;
      const sharp = (await import('sharp')).default;
      const meta = await sharp(targetAbs).metadata().catch(() => null);
      if (meta) {
        record.width = meta.width || 0;
        record.height = meta.height || 0;
      }
      if (!noThumbs) {
        await writeThumbnails(targetAbs, key, dataRootAbs, { force }).catch(error => {
          warn(`缩略图生成失败 ${key}: ${error.message}`);
        });
      }
    }

    photos.push(record);
    if ((i + 1) % 20 === 0 || i === rows.length - 1) {
      log(`  处理 ${i + 1}/${rows.length}  ${targetName}  Day ${day}  ${date}`);
    }
  } catch (error) {
    skipped.push({ source: row.sourceFile, reason: error.message });
    warn(`跳过 ${path.basename(row.sourceFile)}：${error.message}`);
  }
}

const byDayMap = new Map();
for (const photo of photos) {
  const entry = byDayMap.get(photo.day) || { day: photo.day, date: photo.date, count: 0 };
  entry.count += 1;
  byDayMap.set(photo.day, entry);
}
const byDay = [...byDayMap.values()].sort((a, b) => a.day - b.day);

const avgHamming = hammingValues.length
  ? Math.round((hammingValues.reduce((sum, n) => sum + n, 0) / hammingValues.length) * 10) / 10
  : null;
const maxHamming = hammingValues.length ? Math.max(...hammingValues) : null;

const manifest = {
  slug,
  generatedAt: dateTimeLocal(new Date()),
  sourceDir,
  rawDir,
  photoDir: keyPrefix,
  startDate: fallbackStart,
  mapping: {
    method: 'manifest target→raw source + sequential webp; verified by dHash',
    dhash: {
      pairs: hammingValues.length,
      avgHamming,
      maxHamming,
      threshold: maxDistance,
      conflicts: conflicts.length,
    },
  },
  stats: {
    total: photos.length,
    byDay,
  },
  targetToSource: Object.fromEntries(photos.map(photo => [photo.target, photo.source])),
  photos,
};

const manifestPath = path.resolve(ROOT, String(args.manifest || path.join('data', 'trips', slug, 'manifest.json')));
if (!dryRun) await writeJson(manifestPath, manifest);

log('\n========== 照片导入结果 ==========');
log(`输出目录：${destAbs}`);
log(`存储 key 前缀：${keyPrefix}`);
log(`照片：${photos.length} 张`);
for (const day of byDay) log(`  Day ${day.day}  ${day.date}  ${day.count} 张`);
log(`dHash：${hammingValues.length} 对，平均 ${avgHamming ?? '-'} / 64，最大 ${maxHamming ?? '-'}`);
if (conflicts.length) {
  warn(`\n⚠ 发现 ${conflicts.length} 个 dHash 冲突（目标 webp 与原始照片不匹配）：`);
  for (const conflict of conflicts) warn(`  ${conflict.target} ← ${conflict.source}  distance=${conflict.distance ?? '?'}`);
  warn('  未覆盖冲突文件。确认对应关系后加 --force，或调整 --name-mode / 手动映射。');
}
if (skipped.length) {
  warn(`\n⚠ 跳过 ${skipped.length} 个文件：`);
  for (const item of skipped) warn(`  ${item.source}: ${item.reason}`);
}
if (!dryRun) log(`\nmanifest：${manifestPath}`);
if (dryRun) log('\n（dry-run：未写入任何文件）');

if (!photos.length) process.exit(1);
if (conflicts.length) process.exit(2);
