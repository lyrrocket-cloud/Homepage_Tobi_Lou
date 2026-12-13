#!/usr/bin/env node
// 组装站点行程数据：manifest + gps.json → src/content/trips/<slug>.json，
// 并写 settings.json 的标题/地点/分类/日期/每日封面，以及按天 hikingNotes 徒步说明。
//
// 示例：
//   node .trae/skills/new-trip/scripts/build-trip-content.mjs \
//     --slug 202610CSHK --title "潮汕 香港" --destination "Shenzhen · Hong Kong" \
//     --photo-dir trips/guangdong-hk --start-date 2026-10-02 \
//     --hiking-notes-from-track

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, parseArgs, requireArg, printHelp, log, warn, fail,
  exists, readJson, writeJson, dateOnly, median, round6, bboxOf, haversineKm,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('组装行程内容 JSON', [
    '必填：',
    '  --slug <slug>         行程 slug',
    '可选：',
    '  --title <text>        标题；settings.json 存在时可省略',
    '  --destination <text>  地点文字',
    '  --category <分类>     影像集分类：朋友/家庭/工作/个人（或英文 ID）',
    '  --photo-dir <key>     照片 key 前缀，默认读 manifest.photoDir',
    '  --start-date <date>   开始日期 YYYY-MM-DD',
    '  --end-date <date>     结束日期 YYYY-MM-DD',
    '  --cover <key>         主封面 key，默认第一天第一张',
    '  --center <lng,lat>    地图投影中心，默认所有 GPS 点位中位数',
    '  --out <file>          输出，默认 src/content/trips/<slug>.json',
    '  --hiking-notes <json> 按天徒步说明 JSON 数组，或 @file 路径',
    '  --hiking-notes-file <file>  从 JSON 文件读取徒步说明',
    '  --hiking-notes-from-track   用 track-day*.json 自动生成里程/爬升说明',
    '  --no-settings         不写 data/trips/<slug>/settings.json',
    '  --force-settings      覆盖已存在的 settings.json',
  ]);
  process.exit(0);
}

const slug = requireArg(args, 'slug');
const dataRootAbs = path.resolve(ROOT, String(args['data-root'] || 'data'));
const manifestPath = path.join(dataRootAbs, 'trips', slug, 'manifest.json');
const gpsPath = path.join(dataRootAbs, 'trips', slug, 'gps.json');
const settingsPath = path.join(dataRootAbs, 'trips', slug, 'settings.json');
const tripDir = path.join(dataRootAbs, 'trips', slug);

if (!(await exists(manifestPath))) fail(`缺少 ${manifestPath}，请先运行 import-photos.mjs`);
const manifest = await readJson(manifestPath);
const photos = Array.isArray(manifest.photos) ? manifest.photos : [];
if (!photos.length) fail('manifest 里没有 photos');

const gps = (await exists(gpsPath)) ? await readJson(gpsPath) : null;
const oldSettings = (await exists(settingsPath)) ? await readJson(settingsPath) : null;

const title = String(args.title || oldSettings?.title || '');
if (!title) fail('缺少 --title（settings.json 里也没有 title）');
const destination = String(args.destination || oldSettings?.location || '');
const CATEGORY_IDS = new Set(['friend', 'family', 'work', 'personal']);
const CATEGORY_LABELS = { 朋友: 'friend', 家庭: 'family', 工作: 'work', 个人: 'personal' };
const normalizeCategory = value => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const ids = raw
    .split(',')
    .map(item => item.trim())
    .map(item => CATEGORY_LABELS[item] || item)
    .filter(item => CATEGORY_IDS.has(item));
  return [...new Set(ids)].join(',');
};
const categoryArg = String(args.category || '').trim();
const category = normalizeCategory(categoryArg || oldSettings?.category || '');
if (categoryArg && !category) fail('--category 仅支持 朋友/家庭/工作/个人（或 friend/family/work/personal）');
const photoDir = String(args['photo-dir'] || manifest.photoDir || '');
const startDate = String(args['start-date'] || oldSettings?.startDate || manifest.startDate || gps?.days?.[0]?.date || dateOnly(photos[0]?.time) || '');
const endDate = String(args['end-date'] || oldSettings?.endDate || gps?.days?.[gps.days.length - 1]?.date || dateOnly(photos[photos.length - 1]?.time) || startDate);

const gpsDays = new Map((gps?.days || []).map(day => [Number(day.index), day]));
const dayMap = new Map();

for (const day of gps?.days || []) {
  dayMap.set(Number(day.index), {
    index: Number(day.index),
    date: day.date,
    gpsPoints: day.points || [],
    photos: [],
  });
}

for (const photo of photos) {
  let dayIndex = Number(photo.day);
  if (!Number.isFinite(dayIndex) || dayIndex <= 0) {
    const date = photo.date || dateOnly(photo.time);
    const matched = [...gpsDays.values()].find(day => day.date === date);
    if (matched) dayIndex = Number(matched.index);
    else {
      const sortedDates = [...new Set(photos.map(p => p.date || dateOnly(p.time)).filter(Boolean))].sort();
      dayIndex = Math.max(1, sortedDates.indexOf(date) + 1);
    }
  }
  const entry = dayMap.get(dayIndex) || {
    index: dayIndex,
    date: photo.date || dateOnly(photo.time) || '',
    gpsPoints: [],
    photos: [],
  };
  if (!entry.date) entry.date = photo.date || dateOnly(photo.time) || '';
  entry.photos.push(photo);
  dayMap.set(dayIndex, entry);
}

const allGpsPoints = [...dayMap.values()].flatMap(day => day.gpsPoints);
let projectionCenter = null;
if (args.center) {
  const [lng, lat] = String(args.center).split(',').map(Number);
  if (Number.isFinite(lng) && Number.isFinite(lat)) projectionCenter = [round6(lng), round6(lat)];
}
if (!projectionCenter && allGpsPoints.length) {
  projectionCenter = [round6(median(allGpsPoints.map(p => p.lng))), round6(median(allGpsPoints.map(p => p.lat)))];
}
if (!projectionCenter) {
  projectionCenter = [0, 0];
  warn('⚠ 没有 GPS 点位，projection.center 暂用 [0, 0]；活动页将无法正确定位。');
}

const days = [...dayMap.values()]
  .sort((a, b) => a.index - b.index)
  .map(entry => {
    const points = entry.gpsPoints;
    const coords = points.length
      ? [round6(median(points.map(p => p.lng))), round6(median(points.map(p => p.lat)))]
      : bboxOf(points)
        ? [round6((bboxOf(points)[0] + bboxOf(points)[2]) / 2), round6((bboxOf(points)[1] + bboxOf(points)[3]) / 2)]
        : projectionCenter;
    const sortedPhotos = entry.photos
      .slice()
      .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')) || String(a.name || '').localeCompare(String(b.name || '')));
    const photoKeys = sortedPhotos.map(photo => photo.target).filter(Boolean);
    return {
      index: entry.index,
      title: `Day ${String(entry.index).padStart(2, '0')}`,
      subtitle: entry.date,
      date: entry.date,
      coords,
      stats: { photos: photoKeys.length },
      cover: photoKeys[0],
      photos: photoKeys,
    };
  });

const totalPhotos = days.reduce((sum, day) => sum + day.photos.length, 0);
const firstDayDate = days[0]?.date || startDate;
const lastDayDate = days[days.length - 1]?.date || endDate;
const cover = String(args.cover || oldSettings?.mainCover || days[0]?.photos?.[0] || photos[0]?.target || '');

const content = {
  slug,
  title,
  subtitle: `${totalPhotos} photos · ${days.length} days`,
  date: String(firstDayDate).slice(0, 7),
  destination,
  cover,
  stats: { days: days.length, photos: totalPhotos },
  projection: { center: projectionCenter, scale: 1600 },
  days,
};

const outPath = path.resolve(ROOT, String(args.out || path.join('src', 'content', 'trips', `${slug}.json`)));
await writeJson(outPath, content);

function cleanMetric(raw, fallbackUnit) {
  if (!raw) return null;
  const value = typeof raw === 'object' ? raw.value : raw;
  const unit = typeof raw === 'object' ? raw.unit : '';
  const text = typeof value === 'number' ? String(value) : String(value || '').trim();
  if (!/^\d{1,6}(?:\.\d{1,3})?$/.test(text)) return null;
  return { value: text, unit: String(unit || fallbackUnit).slice(0, 8) };
}

function normalizeHikingNotes(input) {
  const list = Array.isArray(input)
    ? input
    : Array.isArray(input?.hikingNotes)
      ? input.hikingNotes
      : [];
  const notes = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const day = Number(item.day);
    if (!Number.isInteger(day) || day < 1 || day > 99 || seen.has(day)) continue;
    const title = String(item.title || '').trim().slice(0, 80);
    const distance = cleanMetric(item.stats?.distance, 'Km');
    const ascent = cleanMetric(item.stats?.ascent, 'm');
    if (!title || !distance || !ascent) {
      warn(`跳过无效 hikingNotes：day=${item.day}（需要 title/distance/ascent）`);
      continue;
    }
    notes.push({
      day,
      kicker: String(item.kicker || '徒步').trim().slice(0, 20) || '徒步',
      title,
      stats: { distance, ascent },
    });
    seen.add(day);
  }
  return notes;
}

async function loadHikingNotesArg() {
  const raw = args['hiking-notes'];
  if (raw !== undefined) {
    if (raw === true) fail('--hiking-notes 需要 JSON 数组或 @file 路径');
    let text = String(raw);
    const maybeFile = path.resolve(ROOT, text.startsWith('@') ? text.slice(1) : text);
    if (text.startsWith('@') || (await exists(maybeFile))) {
      text = await fs.readFile(maybeFile, 'utf8');
    }
    try {
      return normalizeHikingNotes(JSON.parse(text));
    } catch (error) {
      fail(`--hiking-notes JSON 解析失败：${error.message}`);
    }
  }
  if (args['hiking-notes-file']) {
    const file = path.resolve(ROOT, String(args['hiking-notes-file']));
    if (!(await exists(file))) fail(`--hiking-notes-file 不存在：${file}`);
    return normalizeHikingNotes(await readJson(file));
  }
  return [];
}

async function hikingNotesFromTracks() {
  const names = (await fs.readdir(tripDir).catch(() => []))
    .filter(name => /^track-day\d+\.json$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const notes = [];
  for (const name of names) {
    const day = Number(name.match(/track-day(\d+)\.json/)?.[1]);
    const track = await readJson(path.join(tripDir, name)).catch(() => null);
    if (!track) continue;
    const features = (track.features || []).filter(feature => feature.geometry?.type === 'LineString');
    let km = 0;
    let ascent = 0;
    for (const feature of features) {
      const coords = feature.geometry.coordinates || [];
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
    notes.push({
      day,
      kicker: '徒步',
      title: String(track.name || `Day ${day} 徒步`).slice(0, 80),
      stats: {
        distance: { value: km.toFixed(2), unit: 'Km' },
        ascent: { value: String(Math.round(ascent)), unit: 'm' },
      },
    });
  }
  return notes;
}

const explicitNotes = await loadHikingNotesArg();
const autoNotes = args['hiking-notes-from-track'] ? await hikingNotesFromTracks() : [];
const notesByDay = new Map([...autoNotes, ...explicitNotes].map(note => [note.day, note]));
const hikingNotes = [...notesByDay.values()].sort((a, b) => a.day - b.day);
const notesProvided = Boolean(args['hiking-notes'] || args['hiking-notes-file'] || args['hiking-notes-from-track']);

const writeSettings = !args['no-settings'];
if (writeSettings) {
  if (!(await exists(settingsPath)) || args['force-settings'] || notesProvided || Boolean(categoryArg)) {
    const covers = {
      ...(oldSettings?.covers || {}),
      ...Object.fromEntries(days.filter(day => day.cover).map(day => [String(day.index), day.cover])),
    };
    const settings = {
      ...(oldSettings || {}),
      title,
      location: destination,
      ...(category ? { category } : {}),
      mainCover: cover,
      startDate: firstDayDate,
      endDate: lastDayDate,
      covers,
      ...(notesProvided ? { hikingNotes: hikingNotes.length ? hikingNotes : undefined } : {}),
    };
    await writeJson(settingsPath, settings);
    log(`已写入 ${settingsPath}`);
  } else {
    log(`保留已有 ${settingsPath}（加 --force-settings 或 --hiking-notes 可覆盖）`);
  }
}

log('\n========== 行程内容 JSON ==========');
log(`输出：${outPath}`);
log(`标题：${title}`);
log(`地点：${destination || '-'}`);
log(`分类：${category || '-'}`);
log(`日期：${firstDayDate} → ${lastDayDate}`);
log(`照片：${totalPhotos} 张 / ${days.length} 天`);
for (const day of days) {
  const gpsCount = dayMap.get(day.index)?.gpsPoints.length || 0;
  log(`  Day ${day.index}  ${day.date}  照片 ${String(day.photos.length).padStart(2)}  点位 ${String(gpsCount).padStart(2)}  center ${day.coords.join(', ')}`);
}
log(`投影中心：${projectionCenter.join(', ')}`);
if (notesProvided) {
  if (hikingNotes.length) {
    log(`徒步说明：${hikingNotes.length} 天`);
    for (const note of hikingNotes) {
      log(`  Day ${note.day}  ${note.kicker} / ${note.title}  ${note.stats.distance.value} ${note.stats.distance.unit || ''} · ${note.stats.ascent.value} ${note.stats.ascent.unit || ''}`);
    }
  } else {
    warn('⚠ 指定了徒步说明参数，但没有生成有效 hikingNotes');
  }
}
if (photoDir && manifest.photoDir && photoDir !== manifest.photoDir) {
  warn(`⚠ --photo-dir (${photoDir}) 与 manifest.photoDir (${manifest.photoDir}) 不一致`);
}
if (days.some(day => !day.photos.length)) warn('⚠ 有 Day 没有照片，请检查 manifest 的 day/date 字段');
