#!/usr/bin/env node
// 行程 GPS 提取：同时看导出目录与原片目录，按 XMP crs:RawFileName 把导出图映射回原片。
// 优先级：XMP sidecar（原片/导出图）→ 内嵌 EXIF IFD（exifr）→ exiftool 权威回退。
// 没有 GPS 的照片只报告，不造数据；0 覆盖时先做目录/sidecar/工具诊断，不直接下结论。
//
// 示例：
//   node .trae/skills/new-trip/scripts/extract-gps.mjs \
//     --manifest data/trips/202610CSHK/manifest.json \
//     --slug 202610CSHK \
//     --raw-dir "/Volumes/Raid0 8T/Raw Media/01 Raw Photos/2026/2026-10 广东香港" \
//     --start-date 2026-10-02

import path from 'node:path';
import {
  ROOT, IMAGE_EXTS, parseArgs, argList, requireArg, printHelp, log, warn, fail,
  readJson, writeJson, exists, dateOnly, dateTimeLocal, daysBetween,
  findSidecar, parseXmpSidecar, readEmbeddedGps, readGpsWithExifr, readGpsWithExiftool,
  validLatLng, bboxOf, haversineKm, isGpsVoid, listFilesRecursive,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('行程 GPS 提取', [
    '必填：',
    '  --manifest <file>     import-photos.mjs 生成的 manifest.json',
    '  --slug <slug>         行程 slug',
    '强烈建议：',
    '  --raw-dir <dir>       原片目录，可重复；也可用 manifest.rawDir。',
    '                        Lightroom 导出的 JPG 通常不带 GPS，真正位置在原片或 sidecar。',
    '可选：',
    '  --export-dir <dir>    导出 JPG 目录，默认 manifest.sourceDir 或首张照片所在目录',
    '  --start-date <date>   Day 1 日期，YYYY-MM-DD；默认读 manifest.startDate',
    '  --out <file>          输出，默认 data/trips/<slug>/gps.json',
    '  --max-km <n>          相邻照片视为异常跳点的距离阈值，默认 30',
    '  --probe <file>        指定工具对照样片（默认自动选第一张有原片的照片）',
    '  --no-probe            不打印样片工具对照（0 覆盖时仍会打印诊断）',
    '环境：',
    '  EXIFTOOL_PATH         exiftool 可执行文件路径，默认 exiftool（需 13.x）',
  ]);
  process.exit(0);
}

const manifestPath = path.resolve(ROOT, requireArg(args, 'manifest'));
const slug = requireArg(args, 'slug');
const outPath = path.resolve(ROOT, String(args.out || path.join('data', 'trips', slug, 'gps.json')));
const maxKm = Number(args['max-km'] || 30);
const noProbe = Boolean(args['no-probe']);

if (!(await exists(manifestPath))) fail(`manifest 不存在：${manifestPath}`);
const manifest = await readJson(manifestPath);

const photos = Array.isArray(manifest.photos)
  ? manifest.photos
  : Object.entries(manifest.targetToSource || {}).map(([target, source]) => ({ target, source, rawName: path.basename(source) }));
if (!photos.length) fail('manifest 里没有 photos / targetToSource 数据');

const resolvePath = value => (path.isAbsolute(String(value)) ? String(value) : path.resolve(ROOT, String(value)));
const firstSource = photos.find(photo => photo.source)?.source || '';
const exportDir = resolvePath(
  args['export-dir'] || manifest.sourceDir || (firstSource ? path.dirname(resolvePath(firstSource)) : ''),
);
const rawDirs = [...new Set(
  [...argList(args['raw-dir']), ...(manifest.rawDir ? [manifest.rawDir] : [])]
    .filter(Boolean)
    .map(resolvePath),
)];

const startDate = String(args['start-date'] || manifest.startDate || '');
const manifestDates = photos.map(photo => photo.date || dateOnly(photo.time)).filter(Boolean);
const uniqueDates = [...new Set(manifestDates)].sort();
const fallbackStart = startDate || uniqueDates[0] || '';

// ---------- 原片索引：basename / stem / sidecar stem ----------

const rawByBasename = new Map();
const rawByStem = new Map();
const sidecarByStem = new Map();
let rawFileCount = 0;
let sidecarCount = 0;
const indexedDirs = [];

async function indexRawDir(dir) {
  if (!(await exists(dir))) {
    indexedDirs.push({ dir, exists: false, files: 0 });
    return;
  }
  const all = await listFilesRecursive(dir).catch(() => []);
  for (const file of all) {
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file);
    if (ext === '.xmp') {
      sidecarCount += 1;
      const stem = path.basename(file, path.extname(file)).toLowerCase();
      if (!sidecarByStem.has(stem)) sidecarByStem.set(stem, file);
      continue;
    }
    if (!IMAGE_EXTS.has(ext)) continue;
    rawFileCount += 1;
    rawByBasename.set(base.toLowerCase(), file);
    const stem = path.basename(file, path.extname(file)).toLowerCase();
    const list = rawByStem.get(stem) || [];
    list.push(file);
    rawByStem.set(stem, list);
  }
  indexedDirs.push({ dir, exists: true, files: all.length });
}

for (const dir of rawDirs) await indexRawDir(dir);

function uniquePaths(paths) {
  return [...new Set(paths.filter(Boolean))];
}

async function resolveSources(photo) {
  const exportFile = photo.source && (await exists(resolvePath(photo.source))) ? resolvePath(photo.source) : null;
  const exportSidecar = exportFile ? await findSidecar(exportFile) : null;
  const exportStem = exportFile ? path.basename(exportFile, path.extname(exportFile)).toLowerCase() : '';

  let rawFile = null;
  if (exportStem && rawByStem.has(exportStem) && rawByStem.get(exportStem).length === 1) {
    rawFile = rawByStem.get(exportStem)[0];
  }

  // 导出图 sidecar 里的 crs:RawFileName 是权威映射
  const exportSidecars = uniquePaths([
    exportSidecar,
    exportStem ? sidecarByStem.get(exportStem) : null,
  ]);
  for (const sidecar of exportSidecars) {
    try {
      const parsed = await parseXmpSidecar(sidecar);
      if (parsed.rawFileName) {
        rawFile = rawByBasename.get(parsed.rawFileName.toLowerCase()) || rawFile;
      }
    } catch {
      // 单个 sidecar 损坏不阻断整体
    }
  }
  if (!rawFile && exportStem && rawByStem.get(exportStem)?.length) {
    rawFile = rawByStem.get(exportStem)[0];
  }

  const rawSidecar = rawFile ? await findSidecar(rawFile) : null;
  const rawStem = rawFile ? path.basename(rawFile, path.extname(rawFile)).toLowerCase() : '';
  const rawSidecars = uniquePaths([
    rawSidecar,
    rawStem ? sidecarByStem.get(rawStem) : null,
  ]);

  // 原片 sidecar 优先，其次导出图 sidecar
  const sidecars = uniquePaths([...rawSidecars, ...exportSidecars]);
  return { exportFile, rawFile, sidecars };
}

// ---------- 工具对照 ----------

function toolReading(label, reading) {
  if (!reading) return `${label}: 不可用（未安装或路径错误）`;
  const lat = reading.lat ?? reading.raw?.GPSLatitude;
  const lng = reading.lng ?? reading.raw?.GPSLongitude;
  const status = reading.gpsStatus ? ` status=${reading.gpsStatus}` : '';
  const time = reading.time ? ` time=${reading.time}` : '';
  if (reading.error && !validLatLng(Number(lat), Number(lng))) {
    return `${label}: ${reading.error}${time}${status} raw=(${lat ?? '-'}, ${lng ?? '-'})`;
  }
  return `${label}: (${lat}, ${lng})${time}${status}`;
}

async function probeSample(label, file) {
  if (!file || !(await exists(file))) return null;
  const sidecar = await findSidecar(file);
  const xmp = sidecar ? await parseXmpSidecar(sidecar).catch(() => null) : null;
  const exifr = await readGpsWithExifr(file);
  const exiftool = await readGpsWithExiftool(file);
  log(`\n  [${label}] ${file}`);
  log(`    XMP sidecar: ${xmp ? `(${xmp.lat ?? '-'}, ${xmp.lng ?? '-'})${xmp.time ? ` time=${xmp.time}` : ''}${xmp.gpsStatus ? ` status=${xmp.gpsStatus}` : ''}${xmp.rawFileName ? ` raw=${xmp.rawFileName}` : ''}` : '无 sidecar'}`);
  log(`    ${toolReading('exifr', exifr)}`);
  log(`    ${toolReading('exiftool', exiftool)}`);
  return { label, file, xmp, exifr, exiftool };
}

async function getExiftoolVersion() {
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const run = promisify(execFile);
    const { stdout } = await run(process.env.EXIFTOOL_PATH || 'exiftool', ['-ver'], { timeout: 5000 });
    return stdout.trim();
  } catch {
    return '';
  }
}

async function printDiagnostics() {
  const exiftoolVersion = await getExiftoolVersion();
  warn('\n========== GPS 0 覆盖诊断 ==========');
  warn(`照片：${photos.length} 张`);
  warn(`导出目录：${exportDir || '(未识别)'}  ${exportDir && (await exists(exportDir)) ? '存在' : '不存在'}`);
  if (rawDirs.length) {
    for (const item of indexedDirs) {
      warn(`原片目录：${item.dir}  ${item.exists ? `存在，${item.files} 个文件` : '不存在'}`);
    }
    warn(`原片索引：${rawFileCount} 个图片，${sidecarCount} 个 XMP sidecar`);
  } else {
    warn('原片目录：未提供 --raw-dir。Lightroom 导出的 JPG 通常没有 GPS，必须在原片上取 GPS。');
  }
  warn(`exiftool：${exiftoolVersion ? `版本 ${exiftoolVersion}` : '不可用（请安装独立版 13.x，或设置 EXIFTOOL_PATH）'}`);
  warn('0 覆盖不等于没有 GPS。先核对这些再看结论：');
  warn('  1) 导出 JPG 是否只是成片，GPS 在原片 ARW/HEIC/DNG 里');
  warn('  2) --raw-dir 是否指向原片批次目录，而不是导出目录');
  warn('  3) 原片/导出目录是否有 .xmp sidecar，crs:RawFileName 是否能映射回原片');
  warn('  4) exifr 读不出 DJI DNG / iPhone DNG 时，exiftool 是否能读到');
  await probeSample('诊断样片', args.probe ? resolvePath(args.probe) : (photos.find(photo => photo.source)?.source ? resolvePath(photos.find(photo => photo.source).source) : null));
}

// ---------- 按天分组 ----------

function dayOf(record) {
  const date = record.date || dateOnly(record.time);
  if (date && fallbackStart) {
    const diff = daysBetween(fallbackStart, date);
    if (diff !== null) return { day: diff + 1, date };
  }
  if (Number.isFinite(Number(record.day)) && Number(record.day) > 0) {
    return { day: Number(record.day), date: date || '' };
  }
  if (date) {
    const idx = uniqueDates.indexOf(date);
    if (idx >= 0) return { day: idx + 1, date };
  }
  return { day: null, date };
}

const allByDay = new Map();
for (const photo of photos) {
  const { day, date } = dayOf(photo);
  if (!day) continue;
  const entry = allByDay.get(day) || { day, date, count: 0 };
  entry.count += 1;
  if (date) entry.date = date;
  allByDay.set(day, entry);
}

const pointsByDay = new Map();
const missing = [];
const rawMissing = [];
const gpsSourceCount = { xmp: 0, embedded: 0, exiftool: 0 };
const gpsStatusCount = {};
const voidPoints = [];

// 默认样片：第一张能解析到原片的照片；没有原片则用第一张导出图
if (!noProbe) {
  let probe = args.probe ? { label: '指定样片', file: resolvePath(args.probe) } : null;
  if (!probe) {
    for (const photo of photos) {
      const { exportFile, rawFile } = await resolveSources(photo);
      if (rawFile || exportFile) {
        probe = { label: rawFile ? '原片' : '导出图', file: rawFile || exportFile };
        break;
      }
    }
  }
  if (probe) {
    log('\n========== GPS 工具对照（同一张样片） ==========');
    await probeSample(probe.label, probe.file);
  }
}

for (let i = 0; i < photos.length; i++) {
  const photo = photos[i];
  if (!photo.source) {
    missing.push({ photo: photo.target, reason: 'manifest 没有 source' });
    continue;
  }

  const { exportFile, rawFile, sidecars } = await resolveSources(photo);
  if (!rawFile && rawDirs.length) rawMissing.push({ photo: photo.target, exportFile });

  let xmp = null;
  for (const sidecar of sidecars) {
    try {
      const parsed = await parseXmpSidecar(sidecar);
      if (!xmp) xmp = parsed;
      if (validLatLng(parsed.lat, parsed.lng)) {
        xmp = parsed;
        break;
      }
    } catch (error) {
      warn(`XMP 解析失败 ${sidecar}: ${error.message}`);
    }
  }

  const candidates = [];
  if (rawFile) candidates.push(rawFile);
  if (exportFile && exportFile !== rawFile) candidates.push(exportFile);

  let embedded = null;
  for (const candidate of candidates) {
    const reading = await readEmbeddedGps(candidate);
    if (!embedded) embedded = reading;
    if (validLatLng(reading.lat, reading.lng)) {
      embedded = reading;
      break;
    }
  }

  const lat = xmp?.lat ?? embedded?.lat ?? null;
  const lng = xmp?.lng ?? embedded?.lng ?? null;
  const gpsSource = xmp?.lat ? 'xmp' : embedded?.lat ? embedded.source || 'embedded' : '';
  const time = xmp?.time || embedded?.time || photo.time || '';
  const date = dateOnly(time) || photo.date || '';
  const { day } = dayOf({ ...photo, time, date });

  if (!validLatLng(lat, lng)) {
    missing.push({
      photo: photo.target,
      source: rawFile || exportFile || photo.source,
      reason: rawFile
        ? '原片与导出图都没有有效 GPS（含 XMP sidecar）'
        : rawDirs.length
          ? '没找到原片，导出图也没有有效 GPS'
          : '导出图没有有效 GPS，且未提供 --raw-dir',
    });
    continue;
  }
  if (!day) {
    missing.push({ photo: photo.target, source: rawFile || exportFile || photo.source, reason: '没有可用拍摄时间，无法分 Day' });
    continue;
  }

  const imageSource = rawFile || exportFile || photo.source;
  const point = {
    photo: photo.target,
    file: photo.rawName || photo.file || path.basename(imageSource),
    source: imageSource,
    exportSource: exportFile || photo.source,
    rawSource: rawFile || '',
    sidecar: xmp?.sidecar || '',
    time: dateTimeLocal(time),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    gpsSource,
  };
  if (embedded?.gpsStatus || xmp?.gpsStatus) point.gpsStatus = embedded?.gpsStatus || xmp?.gpsStatus;

  if (point.gpsStatus) {
    gpsStatusCount[point.gpsStatus] = (gpsStatusCount[point.gpsStatus] || 0) + 1;
    if (isGpsVoid(point.gpsStatus)) {
      voidPoints.push({ photo: point.photo, day, status: point.gpsStatus, time: point.time });
    }
  }
  gpsSourceCount[gpsSource] = (gpsSourceCount[gpsSource] || 0) + 1;

  const list = pointsByDay.get(day) || [];
  list.push(point);
  pointsByDay.set(day, list);

  if ((i + 1) % 20 === 0 || i === photos.length - 1) {
    log(`  解析 ${i + 1}/${photos.length}  ${photo.target}  ${gpsSource || '无 GPS'}  ${rawFile ? '原片' : '导出图'}`);
  }
}

const days = [];
for (const [day, base] of [...allByDay.entries()].sort((a, b) => a[0] - b[0])) {
  const points = (pointsByDay.get(day) || []).sort((a, b) => a.time.localeCompare(b.time));
  const bbox = bboxOf(points) || bboxOf(photos.filter(p => dayOf(p).day === day)) || [];
  days.push({
    index: day,
    date: base.date,
    count: base.count,
    gpsCount: points.length,
    bbox,
    points,
  });
}
for (const [day, points] of pointsByDay.entries()) {
  if (days.some(item => item.index === day)) continue;
  const sorted = points.sort((a, b) => a.time.localeCompare(b.time));
  days.push({
    index: day,
    date: dateOnly(sorted[0]?.time) || '',
    count: sorted.length,
    gpsCount: sorted.length,
    bbox: bboxOf(sorted) || [],
    points: sorted,
  });
}
days.sort((a, b) => a.index - b.index);

const outliers = [];
for (const day of days) {
  for (let i = 1; i < day.points.length; i++) {
    const prev = day.points[i - 1];
    const curr = day.points[i];
    const km = haversineKm(prev, curr);
    if (km > maxKm) {
      outliers.push({
        day: day.index,
        km: Math.round(km * 10) / 10,
        from: prev.photo,
        to: curr.photo,
        fromTime: prev.time,
        toTime: curr.time,
      });
    }
  }
}

const withGps = days.reduce((sum, day) => sum + day.gpsCount, 0);

if (!withGps) {
  await printDiagnostics();
  if (missing.length) {
    warn(`\n以下 ${missing.length} 张照片没有写入 GPS 点位：`);
    for (const item of missing.slice(0, 20)) warn(`  ${item.photo}  ${item.reason}`);
    if (missing.length > 20) warn(`  …另有 ${missing.length - 20} 张`);
  }
  if (rawMissing.length) {
    warn(`\n有 ${rawMissing.length} 张导出图没有映射到原片，例如：`);
    for (const item of rawMissing.slice(0, 5)) warn(`  ${item.photo} ← ${item.exportFile}`);
  }
  fail('GPS 提取为 0 覆盖。先按上面的诊断核对导出目录、原片目录、sidecar 和 exiftool，不要直接认定没有 GPS。', 2);
}

const gps = {
  trip: slug,
  generatedAt: dateTimeLocal(new Date()),
  sourceDir: manifest.sourceDir || '',
  rawDirs,
  mapping: {
    method: 'XMP sidecar first (raw/export, crs:RawFileName), then embedded EXIF IFD; exifr with exiftool fallback',
    startDate: fallbackStart,
    exportDir,
    rawDirs,
  },
  stats: {
    totalPhotos: photos.length,
    withGps,
    gpsRatio: photos.length ? Math.round((withGps / photos.length) * 1000) / 1000 : 0,
    gpsSource: gpsSourceCount,
    gpsStatus: gpsStatusCount,
    byDay: days.map(day => ({ day: day.index, date: day.date, count: day.count, bbox: day.bbox })),
    outliers,
    voidPoints,
  },
  days,
};

await writeJson(outPath, gps);

log('\n========== GPS 提取结果 ==========');
log(`输出：${outPath}`);
log(`照片：${photos.length} 张，有 GPS：${withGps} 张（${Math.round((withGps / photos.length) * 100)}%）`);
log(`来源：XMP ${gpsSourceCount.xmp || 0}，内嵌 exifr ${gpsSourceCount.embedded || 0}，exiftool ${gpsSourceCount.exiftool || 0}`);
for (const day of days) {
  log(`  Day ${day.index}  ${day.date}  照片 ${day.count}  点位 ${day.gpsCount}  bbox ${day.bbox.join(', ')}`);
}
if (outliers.length) {
  warn(`\n⚠ 发现 ${outliers.length} 个相邻点位距离异常（>${maxKm}km），已写入 stats.outliers：`);
  for (const item of outliers) warn(`  Day ${item.day}  ${item.km}km  ${item.from} → ${item.to}`);
}
if (voidPoints.length) {
  warn(`\n⚠ 有 ${voidPoints.length} 个点位 GPSStatus 为 Measurement Void，已保留但记录在 stats.voidPoints：`);
  for (const item of voidPoints.slice(0, 10)) warn(`  Day ${item.day}  ${item.photo}  ${item.status}`);
  warn('  可按用户要求剔除，或在活动页 dropByDay 里排除。');
}
if (rawMissing.length) {
  warn(`\n⚠ 有 ${rawMissing.length} 张导出图没有映射到原片，GPS 只能来自导出图本身；请检查 --raw-dir 与 crs:RawFileName。`);
}
if (missing.length) {
  warn(`\n⚠ 以下 ${missing.length} 张照片没有写入 GPS 点位（未造数据）：`);
  for (const item of missing) warn(`  ${item.photo}  ${item.reason}`);
  warn('  处理方式：补 XMP sidecar、指向原片目录，或提供 GPX 轨迹；不要手动插值。');
}
