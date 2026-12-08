#!/usr/bin/env node
// 行程验收：核对照片、GPS 点位与来源、活动页排除清单、视频、轨迹里程/爬升、
// 徒步说明配置、本地瓦片与页面可访问性。
//
// 示例：
//   node .trae/skills/new-trip/scripts/verify-trip.mjs --slug 202610CSHK
//   node .trae/skills/new-trip/scripts/verify-trip.mjs --slug 202610CSHK --base-url http://127.0.0.1:3002

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, parseArgs, requireArg, printHelp, log, warn, fail,
  exists, readJson, haversineKm,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('行程验收', [
    '必填：',
    '  --slug <slug>         行程 slug',
    '可选：',
    '  --data-root <dir>     数据根目录，默认 data',
    '  --content <file>      内容 JSON，默认 src/content/trips/<slug>.json',
    '  --client <file>       trip-page-client.tsx，用于读取 dropByDay 与视频',
    '  --base-url <url>      可选，检查 /api/health 与 /trips/<slug> 状态',
  ]);
  process.exit(0);
}

const slug = requireArg(args, 'slug');
const dataRootAbs = path.resolve(ROOT, String(args['data-root'] || 'data'));
const tripDir = path.join(dataRootAbs, 'trips', slug);
const contentPath = path.resolve(ROOT, String(args.content || path.join('src', 'content', 'trips', `${slug}.json`)));
const clientPath = path.resolve(ROOT, String(args.client || path.join('src', 'components', 'trip-page-client.tsx')));

const problems = [];
const warnings = [];

const content = (await exists(contentPath))
  ? await readJson(contentPath)
  : (problems.push(`缺少内容 JSON：${contentPath}`), null);

const gps = (await exists(path.join(tripDir, 'gps.json')))
  ? await readJson(path.join(tripDir, 'gps.json'))
  : null;
if (!gps) warnings.push('缺少 gps.json：活动页不会有照片点位');
else if (!gps.days?.some(day => day.points?.length)) warnings.push('gps.json 里没有任何点位');

const tilesManifestPath = path.join(ROOT, 'public', 'tiles', 'manifest.json');
const tiles = (await exists(tilesManifestPath)) ? await readJson(tilesManifestPath) : null;
if (!tiles) warnings.push('未找到 public/tiles/manifest.json：活动页会回退远端 OSM 瓦片');

// 解析活动页排除清单（dropByTrip[slug]，兼容旧的全局 dropByDay）
let dropByDay = {};
if (await exists(clientPath)) {
  const source = await fs.readFile(clientPath, 'utf8');
  let blockBody = null;
  const tripBlock = source.match(/const\s+dropByTrip\s*:\s*Record<[\s\S]*?>\s*=\s*\{([\s\S]*?)\n\s*\};/);
  if (tripBlock) {
    const sections = [...tripBlock[1].matchAll(/(['"])([\w-]+)\1\s*:\s*\{([\s\S]*?)\n\s*\},?/g)];
    const section = sections.find(item => item[2] === slug);
    if (section) blockBody = section[3];
  }
  if (blockBody === null) {
    const legacy = source.match(/const\s+dropByDay\s*:\s*Record<number,\s*Set<string>>\s*=\s*\{([\s\S]*?)\n\s*\};/);
    if (legacy) blockBody = legacy[1];
  }
  if (blockBody) {
    const re = /(\d+)\s*:\s*new\s+Set\(\[([^\]]*)\]\)/g;
    let match;
    while ((match = re.exec(blockBody))) {
      const day = Number(match[1]);
      dropByDay[day] = [...match[2].matchAll(/['"]([^'"]+)['"]/g)].map(item => item[1]);
    }
  }
}

// 内容/照片
const contentDays = new Map((content?.days || []).map(day => [Number(day.index), day]));
const gpsDays = new Map((gps?.days || []).map(day => [Number(day.index), day]));
const dayIndexes = [...new Set([...contentDays.keys(), ...gpsDays.keys()])].sort((a, b) => a - b);

let totalPhotos = 0;
let totalGps = 0;
let totalDropped = 0;
let totalActivity = 0;
const perDay = [];
const missingPhotos = [];

for (const index of dayIndexes) {
  const dayPhotos = contentDays.get(index)?.photos || [];
  const dayGpsPoints = gpsDays.get(index)?.points || [];
  const dropped = new Set(dropByDay[index] || []);
  const droppedCount = dayGpsPoints.filter(point => dropped.has(String(point.photo || '').split('/').pop())).length;
  const activityCount = dayGpsPoints.length - droppedCount;
  totalPhotos += dayPhotos.length;
  totalGps += dayGpsPoints.length;
  totalDropped += droppedCount;
  totalActivity += activityCount;
  perDay.push({
    index,
    date: contentDays.get(index)?.date || gpsDays.get(index)?.date || '',
    photos: dayPhotos.length,
    gps: dayGpsPoints.length,
    dropped: droppedCount,
    activity: activityCount,
    droppedKeys: [...dropped],
  });
  for (const key of dayPhotos) {
    if (!(await exists(path.join(dataRootAbs, key)))) missingPhotos.push(key);
  }
}

// 视频
let videoCount = 0;
let videoSource = '';
const videosPath = path.join(tripDir, 'videos.json');
if (await exists(videosPath)) {
  const videos = await readJson(videosPath);
  videoCount = Array.isArray(videos.videos) ? videos.videos.length : 0;
  videoSource = 'data/trips/<slug>/videos.json';
} else if (await exists(clientPath)) {
  const source = await fs.readFile(clientPath, 'utf8');
  const record = source.match(/const\s+TRIP_VIDEOS[\s\S]*?=\s*\{([\s\S]*?)\n\s*\};/);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const block = record
    ? record[1].match(new RegExp(`['"]${escape(slug)}['"]\\s*:\\s*\\[([\\s\\S]*?)\\]`))
    : null;
  if (block) {
    const bvids = new Set([...block[1].matchAll(/bvid:\s*['"]([^'"]+)['"]/g)].map(item => item[1]));
    videoCount = bvids.size;
    videoSource = `trip-page-client.tsx TRIP_VIDEOS['${slug}']`;
  } else {
    videoSource = `trip-page-client.tsx 未找到 TRIP_VIDEOS['${slug}']`;
  }
}

// 轨迹
const tracks = [];
const trackNames = (await exists(tripDir))
  ? (await fs.readdir(tripDir))
      .filter(name => /^track-day\d+\.json$/.test(name))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
  : [];
for (const name of trackNames) {
  const track = await readJson(path.join(tripDir, name));
  const features = (track.features || []).filter(feature => feature.geometry?.type === 'LineString');
  let points = 0;
  let km = 0;
  let ascent = 0;
  const featureDays = new Set();
  for (const feature of features) {
    const day = Number(feature.properties?.day);
    if (Number.isFinite(day)) featureDays.add(day);
    const coords = feature.geometry.coordinates || [];
    points += coords.length;
    for (let i = 1; i < coords.length; i++) {
      km += haversineKm(
        { lng: coords[i - 1][0], lat: coords[i - 1][1] },
        { lng: coords[i][0], lat: coords[i][1] },
      );
      const prevAlt = coords[i - 1][2];
      const currAlt = coords[i][2];
      if (Number.isFinite(prevAlt) && Number.isFinite(currAlt) && currAlt > prevAlt) {
        ascent += currAlt - prevAlt;
      }
    }
  }
  tracks.push({
    name,
    segments: features.length,
    points,
    km: Math.round(km * 100) / 100,
    ascent: Math.round(ascent),
    days: [...featureDays].sort((a, b) => a - b),
  });
  for (const day of featureDays) {
    if (!gpsDays.has(day)) warnings.push(`${name} 的 properties.day=${day} 没有对应的 GPS Day，活动页可能不显示该段轨迹`);
  }
}

const settings = (await exists(path.join(tripDir, 'settings.json')))
  ? await readJson(path.join(tripDir, 'settings.json'))
  : null;
const hikingNotes = Array.isArray(settings?.hikingNotes) ? settings.hikingNotes : [];
const gpsSourceStats = gps?.stats?.gpsSource || {};
const gpsStatusStats = gps?.stats?.gpsStatus || {};
const voidCount = Object.entries(gpsStatusStats)
  .filter(([status]) => /void/i.test(status))
  .reduce((sum, [, count]) => sum + Number(count || 0), 0);

// 可选 HTTP 检查
let http = null;
if (args['base-url']) {
  const base = String(args['base-url']).replace(/\/$/, '');
  const check = async url => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      return res.status;
    } catch (error) {
      return `ERR ${error.message}`;
    }
  };
  http = {
    health: await check(`${base}/api/health`),
    trip: await check(`${base}/trips/${slug}`),
  };
  if (http.health !== 200) problems.push(`/api/health 状态异常：${http.health}`);
  if (http.trip !== 200) problems.push(`/trips/${slug} 状态异常：${http.trip}`);
}

log('\n========== 行程验收 ==========');
log(`行程：${content?.title || slug}  (${slug})`);
log(`地址：/trips/${slug}`);
log('');
log(`GPS 来源：XMP ${gpsSourceStats.xmp || 0} / 内嵌 exifr ${gpsSourceStats.embedded || 0} / exiftool ${gpsSourceStats.exiftool || 0}`);
if (voidCount) {
  log(`GPS 状态：Measurement Void ${voidCount} 个（已保留，可按需剔除）`);
}
if (perDay.length) {
  log('Day    日期        照片    GPS    活动页    排除');
  for (const day of perDay) {
    log(
      `Day ${String(day.index).padStart(2, '0')}  ${(day.date || '-').padEnd(10)}  ${String(day.photos).padStart(3)}   ${String(day.gps).padStart(3)}   ${String(day.activity).padStart(3)}      ${day.dropped}${day.droppedKeys.length ? `  (${day.droppedKeys.join(', ')})` : ''}`,
    );
  }
  log('');
}
log(`照片页：${totalPhotos} 张`);
log(`活动页：${totalActivity} 个点位（GPS ${totalGps}，排除 ${totalDropped}）`);
log(`视频页：${videoCount} 条（${videoSource || '未找到'}）`);
if (tracks.length) {
  for (const track of tracks) {
    log(`轨迹：${track.name}  ${track.segments} 段 / ${track.points} 点 / ${track.km} km / 爬升 ${track.ascent} m  Day ${track.days.join(', ') || '-'}`);
  }
} else {
  log('轨迹：无（track-day*.json 不存在）');
}
if (hikingNotes.length) {
  log(`徒步说明：${hikingNotes.length} 天`);
  for (const note of hikingNotes) {
    log(`  Day ${note.day}  ${note.kicker || '徒步'} / ${note.title}  ${note.stats?.distance?.value ?? '-'} ${note.stats?.distance?.unit || ''} · ${note.stats?.ascent?.value ?? '-'} ${note.stats?.ascent?.unit || ''}`);
  }
} else {
  log('徒步说明：未配置（settings.json hikingNotes）');
}
log(`本地瓦片：${tiles ? `${tiles.total} 张，${(Number(tiles.bytes || 0) / 1024 / 1024).toFixed(1)} MB` : '未生成'}`);
if (http) log(`HTTP：/api/health ${http.health}，/trips/${slug} ${http.trip}`);

if (!content) problems.push('没有内容 JSON，页面不会出现在 /trips 路由');
if (content && totalPhotos === 0) problems.push('内容 JSON 里没有任何照片');
if (missingPhotos.length) {
  problems.push(`有 ${missingPhotos.length} 个照片文件不存在`);
  for (const key of missingPhotos.slice(0, 10)) warn(`  缺失：${key}`);
  if (missingPhotos.length > 10) warn(`  …另有 ${missingPhotos.length - 10} 个`);
}
if (problems.length) {
  warn('\n✗ 验收未通过：');
  for (const problem of problems) warn(`  - ${problem}`);
}
for (const warning of warnings) warn(`⚠ ${warning}`);

if (problems.length) process.exit(2);
log('\n✓ 验收通过');
