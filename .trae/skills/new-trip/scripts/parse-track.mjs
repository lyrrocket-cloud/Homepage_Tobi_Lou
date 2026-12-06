#!/usr/bin/env node
// 徒步轨迹：KML / GPX → GeoJSON FeatureCollection，按天写入 track-dayN.json。
// 活动页按 properties.day 自动匹配当天显示，不写死 Day5。
// 跨年或轨迹时间与 Day 不一致时默认停止，确认后加 --allow-mismatch。
//
// 示例：
//   node .trae/skills/new-trip/scripts/parse-track.mjs \
//     --input "/path/to/麦理浩径.kml" \
//     --slug 202610CSHK --start-date 2026-10-02 --name "麦理浩径一二段精华"

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, parseArgs, requireArg, printHelp, log, warn, fail,
  exists, writeJson, daysBetween, haversineKm, bboxOf, dateOnly,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('轨迹解析（KML / GPX）', [
    '必填：',
    '  --input <file>        轨迹文件 .kml / .gpx',
    '  --slug <slug>         行程 slug',
    '可选：',
    '  --day <n>             归属 Day；默认按首个轨迹时间与 start-date 推算，不写死 Day5',
    '  --start-date <date>   Day 1 日期，用于推算和校验 --day',
    '  --name <text>         轨迹名称，默认取文件内 <name>',
    '  --out <file>          输出，默认 data/trips/<slug>/track-day<n>.json',
    '  --allow-mismatch      跨年或轨迹日期与 Day 不一致时仍然写入（确认后再用）',
  ]);
  process.exit(0);
}

const inputPath = path.resolve(ROOT, requireArg(args, 'input'));
const slug = requireArg(args, 'slug');
const startDate = String(args['start-date'] || '');
const explicitDay = Number(args.day || 0);

if (!(await exists(inputPath))) fail(`轨迹文件不存在：${inputPath}`);
const text = await fs.readFile(inputPath, 'utf8');

function parseGpxPoints(body) {
  const points = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  let match;
  while ((match = re.exec(body))) {
    const attrs = match[1];
    const inner = match[2];
    const lat = Number((attrs.match(/\blat\s*=\s*["']([^"']+)["']/i) || [])[1]);
    const lng = Number((attrs.match(/\blon\s*=\s*["']([^"']+)["']/i) || [])[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const ele = (inner.match(/<ele>([\s\S]*?)<\/ele>/i) || [])[1];
    const time = (inner.match(/<time>([\s\S]*?)<\/time>/i) || [])[1];
    points.push({
      lat,
      lng,
      alt: ele !== undefined && Number.isFinite(Number(ele)) ? Number(ele) : null,
      time: time ? time.trim() : '',
    });
  }
  return points;
}

function parseGpx(source) {
  const name = (
    (source.match(/<trk>[\s\S]*?<name>([\s\S]*?)<\/name>/i) || [])[1] ||
    (source.match(/<name>([\s\S]*?)<\/name>/i) || [])[1] ||
    ''
  ).replace(/<[^>]+>/g, '').trim();
  const segments = [];
  const segRe = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/gi;
  let match;
  while ((match = segRe.exec(source))) {
    const points = parseGpxPoints(match[1]);
    if (points.length > 1) segments.push({ name, points });
  }
  if (!segments.length) {
    const points = parseGpxPoints(source);
    if (points.length > 1) segments.push({ name, points });
  }
  return { format: 'gpx', name, segments };
}

function parseKml(source) {
  const name = (
    (source.match(/<Document>[\s\S]*?<name>([\s\S]*?)<\/name>/i) || [])[1] ||
    (source.match(/<name>([\s\S]*?)<\/name>/i) || [])[1] ||
    ''
  ).replace(/<[^>]+>/g, '').trim();
  const segments = [];

  const lineRe = /<LineString\b[^>]*>([\s\S]*?)<\/LineString>/gi;
  let match;
  while ((match = lineRe.exec(source))) {
    const coordinates = (match[1].match(/<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1] || '';
    const points = coordinates
      .trim()
      .split(/\s+/)
      .map(tuple => {
        const [lng, lat, alt] = tuple.split(',').map(Number);
        return { lat, lng, alt: Number.isFinite(alt) ? alt : null, time: '' };
      })
      .filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
    if (points.length > 1) segments.push({ name, points });
  }

  const trackRe = /<gx:Track\b[^>]*>([\s\S]*?)<\/gx:Track>/gi;
  while ((match = trackRe.exec(source))) {
    const times = [...match[1].matchAll(/<when>([\s\S]*?)<\/when>/gi)].map(item => item[1].trim());
    const coords = [...match[1].matchAll(/<gx:coord>([\s\S]*?)<\/gx:coord>/gi)].map(item => item[1].trim());
    const points = coords
      .map((coord, index) => {
        const [lng, lat, alt] = coord.split(/\s+/).map(Number);
        return { lat, lng, alt: Number.isFinite(alt) ? alt : null, time: times[index] || '' };
      })
      .filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
    if (points.length > 1) segments.push({ name, points });
  }

  if (!segments.length) {
    const coordinates = (source.match(/<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1] || '';
    const points = coordinates
      .trim()
      .split(/\s+/)
      .map(tuple => {
        const [lng, lat, alt] = tuple.split(',').map(Number);
        return { lat, lng, alt: Number.isFinite(alt) ? alt : null, time: '' };
      })
      .filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
    if (points.length > 1) segments.push({ name, points });
  }

  return { format: 'kml', name, segments };
}

const isGpx = /<gpx\b/i.test(text) || /<trkpt\b/i.test(text);
const isKml = /<kml\b/i.test(text) || /<LineString\b/i.test(text) || /<gx:Track\b/i.test(text);
if (!isGpx && !isKml) fail('无法识别轨迹格式：既不是 GPX 也不是 KML');
const parsed = isGpx ? parseGpx(text) : parseKml(text);
if (!parsed.segments.length) fail('轨迹里没有可用的线段（至少需要 2 个点）');

const firstTime = parsed.segments.flatMap(segment => segment.points).map(point => point.time).find(Boolean);
const allTimes = parsed.segments.flatMap(segment => segment.points).map(point => point.time).filter(Boolean).sort();
const firstDate = firstTime ? dateOnly(firstTime) : '';
const lastDate = allTimes.length ? dateOnly(allTimes[allTimes.length - 1]) : '';
const allowMismatch = Boolean(args['allow-mismatch']);

// 不写死 Day：没有 start-date 或轨迹时间时必须人工指定，避免挂错天
if (!explicitDay && !startDate) {
  fail('缺少 --start-date，无法推算轨迹 Day。请提供 --start-date，或显式 --day N。', 2);
}
if (!firstTime && !explicitDay) {
  fail('轨迹没有时间戳，无法自动推算 Day。请显式 --day N，确认后再挂载。', 2);
}

function addDays(iso, offset) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return date.toISOString().slice(0, 10);
}

let day = explicitDay;
if (!day && startDate && firstDate) {
  const diff = daysBetween(startDate, firstDate);
  if (diff !== null) day = diff + 1;
}
if (!day) day = 1;

let mismatch = null;
if (explicitDay && startDate && firstDate) {
  const expectedDate = addDays(startDate, explicitDay - 1);
  if (firstDate !== expectedDate) {
    mismatch = { explicitDay, firstDate, expectedDate };
  }
}
const crossYear = Boolean(startDate && firstDate && startDate.slice(0, 4) !== firstDate.slice(0, 4));

if (crossYear || mismatch) {
  const lines = [];
  if (crossYear) lines.push(`跨年轨迹：start-date ${startDate}，轨迹日期 ${firstDate}；已按完整日期差推算 Day ${day}`);
  if (mismatch) lines.push(`轨迹日期 ${mismatch.firstDate} 与 --day ${mismatch.explicitDay} 对应的 ${mismatch.expectedDate} 不一致`);
  if (!allowMismatch) {
    console.error(`\n✗ ${lines.join('\n✗ ')}`);
    console.error('  先核对轨迹日期与 Day 归属；确认无误后加 --allow-mismatch，或修正 --day / --start-date。\n');
    process.exit(2);
  }
  for (const line of lines) warn(`⚠ ${line}`);
}
if (!startDate) warn('⚠ 没有 --start-date，只能按显式 --day 挂载，无法核对日期。');
if (!firstTime) warn('⚠ 轨迹没有时间戳，已按显式 --day 挂载。');

const trackName = String(args.name || parsed.name || `${slug} Day ${day}`);
const features = parsed.segments.map(segment => ({
  type: 'Feature',
  properties: { name: trackName, day },
  geometry: {
    type: 'LineString',
    coordinates: segment.points.map(point => (
      point.alt === null || point.alt === undefined
        ? [Math.round(point.lng * 1e7) / 1e7, Math.round(point.lat * 1e7) / 1e7]
        : [Math.round(point.lng * 1e7) / 1e7, Math.round(point.lat * 1e7) / 1e7, Math.round(point.alt * 10) / 10]
    )),
  },
}));

const allPoints = parsed.segments.flatMap(segment => segment.points);
let distanceKm = 0;
let elevationGain = 0;
for (const segment of parsed.segments) {
  for (let i = 1; i < segment.points.length; i++) {
    distanceKm += haversineKm(segment.points[i - 1], segment.points[i]);
    const prevAlt = segment.points[i - 1].alt;
    const currAlt = segment.points[i].alt;
    if (Number.isFinite(prevAlt) && Number.isFinite(currAlt) && currAlt > prevAlt) {
      elevationGain += currAlt - prevAlt;
    }
  }
}

const output = {
  type: 'FeatureCollection',
  name: trackName,
  features,
};

const outPath = path.resolve(
  ROOT,
  String(args.out || path.join('data', 'trips', slug, `track-day${day}.json`)),
);
await writeJson(outPath, output);

log('\n========== 轨迹解析结果 ==========');
log(`格式：${parsed.format.toUpperCase()}  名称：${trackName}  归属：Day ${day}`);
log(`轨迹日期：${firstDate || '-'} → ${lastDate || '-'}${crossYear ? '（跨年）' : ''}`);
if (mismatch) log(`日期核对：--day ${mismatch.explicitDay} 对应 ${mismatch.expectedDate}，轨迹实际 ${mismatch.firstDate}（已用 --allow-mismatch 放行）`);
log(`输出：${outPath}`);
log(`线段：${features.length} 段`);
log(`点位：${allPoints.length} 个`);
log(`里程：约 ${Math.round(distanceKm * 100) / 100} km`);
if (elevationGain > 0) log(`累计爬升：约 ${Math.round(elevationGain)} m`);
log(`bbox：${(bboxOf(allPoints) || []).join(', ')}`);
log('活动页会按 properties.day 自动匹配当天轨迹，无需写死 Day5。');
if (features.length > 1) warn('注意：多段轨迹会保持为多个 Feature，活动页会分别绘制。');
