#!/usr/bin/env node
// 「新建行程」技能共用工具：参数、JSON、日期、地理、dHash、XMP 解析。
// 所有脚本都以仓库根目录为 cwd 运行。

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = process.cwd();

export const IMAGE_EXTS = new Set([
  '.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.avif',
  '.tif', '.tiff', '.dng', '.arw', '.cr2', '.nef', '.orf', '.rw2',
]);

export function parseArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) continue;
    const eq = raw.indexOf('=');
    const key = eq >= 0 ? raw.slice(2, eq) : raw.slice(2);
    let value;
    if (eq >= 0) {
      value = raw.slice(eq + 1);
    } else {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        value = next;
        i++;
      } else {
        value = true;
      }
    }
    if (args[key] === undefined) args[key] = value;
    else if (Array.isArray(args[key])) args[key].push(value);
    else args[key] = [args[key], value];
  }
  return args;
}

export function argList(value) {
  if (value === undefined || value === true) return [];
  return Array.isArray(value) ? value : [value];
}

export function requireArg(args, key, hint = '') {
  const value = args[key];
  if (value === undefined || value === true || value === '') {
    fail(`缺少参数 --${key}${hint ? `（${hint}）` : ''}`);
  }
  return String(value);
}

export function printHelp(title, lines) {
  console.log(`\n${title}\n`);
  for (const line of lines) console.log(line);
  console.log('');
}

export function log(...args) {
  console.log(...args);
}

export function warn(...args) {
  console.warn(...args);
}

export function fail(message, code = 1) {
  console.error(`\n✗ ${message}\n`);
  process.exit(code);
}

export async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

export async function writeJson(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, file);
}

export async function listFilesRecursive(dir) {
  const out = [];
  const walk = async current => {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out.push(full);
    }
  };
  await walk(dir);
  return out;
}

export function toPosix(value) {
  return value.split(path.sep).join('/');
}

export function relKey(absPath, rootAbs) {
  const rel = path.relative(rootAbs, absPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`路径不在数据根目录内：${absPath}（根：${rootAbs}）`);
  }
  return toPosix(rel);
}

export function pad3(n) {
  return String(n).padStart(3, '0');
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ---------- 日期 ----------

export function asDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string' && value.trim()) {
    const v = value.trim();
    // EXIF: 2026:10:02 10:21:27
    const exif = v.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (exif) return new Date(+exif[1], +exif[2] - 1, +exif[3], +exif[4], +exif[5], +exif[6]);
    const parsed = new Date(v);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export function dateOnly(value) {
  const d = asDate(value);
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateTimeLocal(value) {
  const d = asDate(value);
  if (!d) return '';
  return `${dateOnly(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function daysBetween(startIso, endIso) {
  const parse = iso => {
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  };
  const a = parse(startIso);
  const b = parse(endIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

export function minDate(dates) {
  return dates.filter(Boolean).sort()[0] || '';
}

// ---------- 地理 ----------

export function haversineKm(a, b) {
  const R = 6371.0088;
  const rad = v => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bboxOf(points) {
  if (!points.length) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
  }
  if (!Number.isFinite(minLng)) return null;
  return [round6(minLng), round6(minLat), round6(maxLng), round6(maxLat)];
}

export function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

export function median(values) {
  const nums = values.filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

// ---------- dHash ----------

export async function dhashOfImage(file) {
  const sharp = (await import('sharp')).default;
  const { data } = await sharp(file, { failOn: 'none' })
    .rotate()
    .resize(9, 8, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bits = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * 9 + x];
      const right = data[y * 9 + x + 1];
      bits.push(left < right ? 1 : 0);
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4).join(''), 2).toString(16);
  }
  return { hex, bits };
}

export function hamming64(a, b) {
  let d = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) d++;
  return d;
}

// ---------- XMP / 坐标 ----------

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseCoordinate(raw, ref = '') {
  if (raw === undefined || raw === null) return null;
  let text = String(raw).trim().replace(/^["']|["']$/g, '');
  let hemisphere = String(ref || '').trim().toUpperCase();
  const hs = text.match(/([NSEW])\s*$/i);
  if (hs) {
    hemisphere = hs[1].toUpperCase();
    text = text.replace(/([NSEW])\s*$/i, '').trim();
  }
  const hp = text.match(/^([NSEW])\s*/i);
  if (hp) {
    hemisphere = hp[1].toUpperCase();
    text = text.replace(/^([NSEW])\s*/i, '').trim();
  }

  let value = null;
  const dms = text.match(/(\d+(?:\.\d+)?)\s*[°d]\s*(\d+(?:\.\d+)?)?\s*['′m]?\s*(\d+(?:\.\d+)?)?\s*["″s]?/i);
  if (/[°′'"dms]/i.test(text) && dms) {
    const deg = Number(dms[1]);
    const min = Number(dms[2] || 0);
    const sec = Number(dms[3] || 0);
    value = deg + min / 60 + sec / 3600;
  } else if (text.includes(',')) {
    const parts = text.split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n));
    if (parts.length >= 3) value = parts[0] + parts[1] / 60 + parts[2] / 3600;
    else if (parts.length === 2) value = parts[0] + parts[1] / 60;
    else if (parts.length === 1) value = parts[0];
  } else {
    value = Number(text);
  }

  if (!Number.isFinite(value)) return null;
  if (hemisphere === 'S' || hemisphere === 'W') value = -Math.abs(value);
  return value;
}

export function validLatLng(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  // (0, 0) 是设备无定位时的占位值，不是有效坐标
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

export async function findSidecar(sourceFile) {
  const dir = path.dirname(sourceFile);
  const base = path.basename(sourceFile);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  const candidates = [
    `${sourceFile}.xmp`,
    path.join(dir, `${stem}.xmp`),
    path.join(dir, `${stem}.XMP`),
    path.join(dir, `${base}.XMP`),
  ];
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate;
  }
  return null;
}

function xmpValue(text, names) {
  for (const name of names) {
    const attrRe = new RegExp(`(?:^|[\\s<])${escapeRegExp(name)}\\s*=\\s*["']([^"']+)["']`, 'i');
    const attr = text.match(attrRe);
    if (attr) return attr[1];
    const elemRe = new RegExp(`<${escapeRegExp(name)}(?:\\s[^>]*)?>([^<]+)</${escapeRegExp(name)}>`, 'i');
    const elem = text.match(elemRe);
    if (elem) return elem[1].trim();
  }
  return null;
}

export async function parseXmpSidecar(sidecarPath) {
  const text = await fs.readFile(sidecarPath, 'utf8');
  const latRaw = xmpValue(text, ['exif:GPSLatitude', 'GPSLatitude', 'drone-dji:GPSLatitude']);
  const lngRaw = xmpValue(text, ['exif:GPSLongitude', 'GPSLongitude', 'drone-dji:GPSLongitude']);
  const latRef = xmpValue(text, ['exif:GPSLatitudeRef', 'GPSLatitudeRef']) || '';
  const lngRef = xmpValue(text, ['exif:GPSLongitudeRef', 'GPSLongitudeRef']) || '';
  const lat = parseCoordinate(latRaw, latRef);
  const lng = parseCoordinate(lngRaw, lngRef);
  const timeRaw = xmpValue(text, [
    'exif:DateTimeOriginal',
    'photoshop:DateCreated',
    'xmp:CreateDate',
    'drone-dji:CreateDate',
  ]);
  const rawFileName = xmpValue(text, ['crs:RawFileName', 'RawFileName']);
  const gpsStatus = xmpValue(text, ['exif:GPSStatus', 'GPSStatus']);
  return {
    lat: validLatLng(lat, lng) ? lat : null,
    lng: validLatLng(lat, lng) ? lng : null,
    time: dateTimeLocal(timeRaw),
    gpsStatus: gpsStatus || null,
    rawFileName: rawFileName ? path.basename(String(rawFileName).trim()) : '',
    sidecar: sidecarPath,
  };
}

export function isGpsVoid(status) {
  return /void|insufficient/i.test(String(status || ''));
}

// exifr 只读内嵌 EXIF IFD。故意不加 xmp: true：部分 iPhone DNG 的内嵌 XMP
// 会遮蔽同文件 GPS IFD，导致 exifr 返回 undefined。
export async function readGpsWithExifr(file) {
  const exifr = (await import('exifr')).default;
  let meta;
  try {
    meta = await exifr.parse(file, {
      gps: true,
      exif: true,
      tiff: true,
      ifd0: true,
      translateValues: true,
      reviveValues: true,
      mergeOutput: true,
    });
  } catch {
    return { lat: null, lng: null, time: '', gpsStatus: null, error: 'exifr 无法解析该文件' };
  }
  if (!meta) return { lat: null, lng: null, time: '', gpsStatus: null, error: '没有 EXIF 数据' };

  let lat = Number(meta.latitude ?? meta.GPSLatitude);
  let lng = Number(meta.longitude ?? meta.GPSLongitude);
  if (!validLatLng(lat, lng)) {
    const latParts = meta.GPSLatitude;
    const lngParts = meta.GPSLongitude;
    if (Array.isArray(latParts) && Array.isArray(lngParts)) {
      const toDeg = parts => Number(parts[0] || 0) + Number(parts[1] || 0) / 60 + Number(parts[2] || 0) / 3600;
      lat = toDeg(latParts);
      lng = toDeg(lngParts);
      const latRef = String(meta.GPSLatitudeRef || meta.latitudeRef || '').toUpperCase();
      const lngRef = String(meta.GPSLongitudeRef || meta.longitudeRef || '').toUpperCase();
      if (latRef.includes('S')) lat = -Math.abs(lat);
      if (lngRef.includes('W')) lng = -Math.abs(lng);
    }
  }

  const gpsStatus = meta.GPSStatus || meta.gpsStatus || null;
  const time = dateTimeLocal(meta.DateTimeOriginal || meta.CreateDate || meta.ModifyDate || meta.DateTimeDigitized);
  if (!validLatLng(lat, lng)) {
    return { lat: null, lng: null, time, gpsStatus, error: 'exifr 没有有效 GPS IFD' };
  }
  return { lat, lng, time, gpsStatus };
}

// exiftool 是权威校验与回退。DJI DNG 等文件 exifr 读不到 GPS，exiftool 可以。
export async function readGpsWithExiftool(file) {
  const exiftool = process.env.EXIFTOOL_PATH || 'exiftool';
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const run = promisify(execFile);
    const { stdout } = await run(
      exiftool,
      ['-j', '-GPS:GPSLatitude#', '-GPS:GPSLongitude#', '-GPS:GPSStatus', '-DateTimeOriginal', file],
      { maxBuffer: 8 * 1024 * 1024 },
    );
    const row = JSON.parse(stdout)[0] || {};
    const lat = Number(row.GPSLatitude);
    const lng = Number(row.GPSLongitude);
    const rawTime = row.DateTimeOriginal;
    const time = rawTime
      ? dateTimeLocal(String(rawTime).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'))
      : '';
    if (!validLatLng(lat, lng)) {
      return { lat: null, lng: null, time, gpsStatus: row.GPSStatus || null, error: 'exiftool 没有有效 GPS', raw: row };
    }
    return { lat, lng, time, gpsStatus: row.GPSStatus || null, raw: row };
  } catch {
    return null;
  }
}

export async function readEmbeddedGps(file) {
  const exifr = await readGpsWithExifr(file);
  if (validLatLng(exifr.lat, exifr.lng)) return { ...exifr, source: 'embedded' };

  const exiftool = await readGpsWithExiftool(file);
  if (exiftool && validLatLng(exiftool.lat, exiftool.lng)) {
    return {
      lat: exiftool.lat,
      lng: exiftool.lng,
      time: exifr.time || exiftool.time,
      gpsStatus: exiftool.gpsStatus,
      source: 'exiftool',
    };
  }
  return {
    lat: null,
    lng: null,
    time: exifr.time || exiftool?.time || '',
    gpsStatus: exiftool?.gpsStatus || exifr.gpsStatus || null,
    error: exiftool?.error || exifr.error || '没有 GPS 字段',
  };
}

// 读取照片时间：优先 XMP sidecar DateTimeOriginal，其次 EXIF DateTimeOriginal，失败回退文件 mtime。
export async function readPhotoTime(file) {
  const sidecar = await findSidecar(file);
  if (sidecar) {
    try {
      const xmp = await parseXmpSidecar(sidecar);
      if (xmp.time) return { time: xmp.time, source: 'xmp' };
    } catch {
      // sidecar 损坏时继续走 EXIF
    }
  }

  let meta = null;
  try {
    const exifr = (await import('exifr')).default;
    meta = await exifr.parse(file, { exif: true, tiff: true, ifd0: true, xmp: true, reviveValues: true, mergeOutput: true });
  } catch {
    meta = null;
  }
  const fromExif = dateTimeLocal(meta?.DateTimeOriginal || meta?.CreateDate || meta?.DateTimeDigitized);
  if (fromExif) return { time: fromExif, source: 'exif' };
  const stat = await fs.stat(file);
  return { time: dateTimeLocal(stat.mtime), source: 'mtime' };
}

export function sha1Short(value) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, 16);
}

export const THUMB_WIDTH_QUALITY = [
  [400, 68],
  [900, 68],
  [1600, 76],
];

export async function writeThumbnails(sourceFile, key, dataRootAbs, { force = false } = {}) {
  const sharp = (await import('sharp')).default;
  const hash = sha1Short(key);
  const dir = path.join(dataRootAbs, '.thumbs');
  await fs.mkdir(dir, { recursive: true });
  const created = [];
  for (const [width, quality] of THUMB_WIDTH_QUALITY) {
    const target = path.join(dir, `${hash}-w${width}-q${quality}.webp`);
    if (!force && (await exists(target))) {
      created.push({ width, target, skipped: true });
      continue;
    }
    await sharp(sourceFile, { failOn: 'none' })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toFile(target);
    created.push({ width, target, skipped: false });
  }
  return created;
}
