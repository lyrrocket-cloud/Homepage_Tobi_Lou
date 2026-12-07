#!/usr/bin/env node
/**
 * 下载活动页所需的本地瓦片。
 *
 * 默认只做估算（dry-run），不会下载。确认量级后再加 --download。
 *
 * 示例：
 *   # 按每天点位 bbox，z8-z15，仅估算
 *   node scripts/download-trip-tiles.mjs --slug 202610CSHK --min-zoom 8 --max-zoom 15
 *
 *   # 按每个点位 3x3 瓦片邻域下载（推荐，避免 Day3 跨城 bbox 爆炸）
 *   node scripts/download-trip-tiles.mjs --slug 202610CSHK --mode cluster --radius 1 --download
 *
 *   # 断点续传：重复执行即可跳过已存在且非空的文件；--force 强制重下
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const UA = 'tobi-trip-tiles/1.0 (+https://tobilou.top)';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const slug = String(args.slug ?? '202610CSHK');
const mode = String(args.mode ?? 'bbox'); // bbox | cluster
const minZoom = Number(args['min-zoom'] ?? 8);
const maxZoom = Number(args['max-zoom'] ?? 15);
const padding = Number(args.padding ?? 0.002);
const radius = Number(args.radius ?? 1);
const concurrency = Number(args.concurrency ?? 3);
const download = Boolean(args.download);
const force = Boolean(args.force);
const maxTiles = Number(args['max-tiles'] ?? 20000);
const outRoot = path.resolve(ROOT, String(args.out ?? 'public/tiles'));
const gpsPath = path.resolve(ROOT, 'data', 'trips', slug, 'gps.json');
const msPerTile = Number(args['ms-per-tile'] ?? 1200);

// 估算用平均体积（KB）；实测 z14 城市瓦片约 20-44KB，海面约 2-10KB，取偏保守值
const avgKb = args['avg-kb'] ? Number(args['avg-kb']) : null;
const defaultAvgKb = z => (z <= 11 ? 12 : z === 12 ? 14 : z === 13 ? 18 : z === 14 ? 22 : 24);

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

function tileCountForBbox(points, z) {
  const lngs = points.map(p => p.lng);
  const lats = points.map(p => p.lat);
  const x0 = lon2x(Math.min(...lngs) - padding, z);
  const x1 = lon2x(Math.max(...lngs) + padding, z);
  const y0 = lat2y(Math.max(...lats) + padding, z);
  const y1 = lat2y(Math.min(...lats) - padding, z);
  const keys = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${z}/${x}/${y}`);
  return keys;
}

function tileKeysForCluster(points, z, rad) {
  const set = new Set();
  for (const p of points) {
    const cx = lon2x(p.lng, z);
    const cy = lat2y(p.lat, z);
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dy = -rad; dy <= rad; dy++) set.add(`${z}/${cx + dx}/${cy + dy}`);
    }
  }
  return [...set];
}

function tileKeysForDay(points, z) {
  return mode === 'cluster' ? tileKeysForCluster(points, z, radius) : tileCountForBbox(points, z);
}

async function main() {
  if (!fs.existsSync(gpsPath)) {
    console.error(`找不到 GPS 文件：${gpsPath}`);
    process.exit(1);
  }
  const gps = JSON.parse(await fsp.readFile(gpsPath, 'utf8'));
  const days = gps.days ?? [];
  if (!days.length) {
    console.error('gps.json 中没有 days 数据');
    process.exit(1);
  }

  const union = new Set();
  const perDay = [];

  for (const day of days) {
    const points = day.points ?? [];
    const daySet = new Set();
    const dayPerZoom = {};
    for (let z = minZoom; z <= maxZoom; z++) {
      const keys = tileKeysForDay(points, z);
      dayPerZoom[z] = keys.length;
      for (const k of keys) {
        daySet.add(k);
        union.add(k);
      }
    }
    perDay.push({ day: day.index, date: day.date, points: points.length, total: daySet.size, perZoom: dayPerZoom });
  }

  // 重新按 union 统计每个 zoom 的唯一瓦片数
  const unionPerZoom = {};
  for (const key of union) {
    const z = Number(key.split('/')[0]);
    unionPerZoom[z] = (unionPerZoom[z] ?? 0) + 1;
  }

  const estBytes = [...union].reduce((sum, key) => {
    const z = Number(key.split('/')[0]);
    return sum + (avgKb ?? defaultAvgKb(z)) * 1024;
  }, 0);
  const estSeconds = Math.ceil((union.size * msPerTile) / 1000 / concurrency);

  console.log(`\n行程：${slug}  模式：${mode}  zoom：${minZoom}-${maxZoom}  padding：${padding}`);
  console.log('每 Day 唯一瓦片数（括号内为各 zoom）：');
  for (const d of perDay) {
    const zoomStr = Object.entries(d.perZoom).map(([z, n]) => `z${z}:${n}`).join(' ');
    console.log(`  Day ${d.day}  ${d.date}  点位 ${String(d.points).padStart(2)}  合计 ${String(d.total).padStart(6)}  ${zoomStr}`);
  }
  console.log('按 zoom 的唯一瓦片数：');
  for (let z = minZoom; z <= maxZoom; z++) {
    console.log(`  z${z}: ${unionPerZoom[z] ?? 0}`);
  }
  console.log(`\n去重后总瓦片：${union.size}`);
  console.log(`估算体积：${(estBytes / 1024 / 1024).toFixed(1)} MB（平均 ${avgKb ?? '按 zoom 取 12-24'} KB/张）`);
  console.log(`估算耗时：约 ${(estSeconds / 60).toFixed(1)} 分钟（并发 ${concurrency}，按 ${msPerTile}ms/张）`);

  if (union.size > maxTiles) {
    console.log(`\n⚠ 总瓦片数 ${union.size} 超过安全阈值 ${maxTiles}。`);
    if (download && !force) {
      console.error('已中止下载。确认要下载请加 --force，或改用 --mode cluster / 降低 --max-zoom。');
      process.exit(2);
    }
  }
  if (estBytes > 300 * 1024 * 1024) {
    console.log('⚠ 估算体积超过 300MB，建议改用 --mode cluster 或降低 --max-zoom。');
  }
  if (!download) {
    console.log('\n当前为估算模式，未下载。确认后加 --download 执行。');
    return;
  }

  // ---------- 下载 ----------
  const tiles = [...union].sort();
  let done = 0;
  let skipped = 0;
  let failed = 0;
  let bytes = 0;
  let webpConverted = 0;
  let webpBytes = 0;

  // 质量可配置（默认 75，与独立转换脚本一致）
  const webpQuality = Number(args['webp-quality'] ?? 75);

  const maybeWebp = async (pngFile, forceConvert = false) => {
    const webpFile = pngFile.replace(/\.png$/i, '.webp');
    let stWebp;
    try { stWebp = await fsp.stat(webpFile); } catch { stWebp = null; }
    if (!forceConvert && stWebp && stWebp.size > 0) return stWebp.size;
    try {
      const tmp = `${webpFile}.tmp-${process.pid}`;
      await sharp(pngFile).webp({ quality: webpQuality }).toFile(tmp);
      await fsp.rename(tmp, webpFile);
      const st = await fsp.stat(webpFile);
      webpConverted++;
      return st.size;
    } catch {
      return 0;
    }
  };

  const worker = async key => {
    const [z, x, y] = key.split('/');
    const dir = path.join(outRoot, z, x);
    const file = path.join(dir, `${y}.png`);
    try {
      const st = await fsp.stat(file).catch(() => null);
      if (!force && st && st.size > 0) {
        skipped++;
        bytes += st.size;
        // PNG 已存在 → 补 WebP（若缺失）
        const wbSize = await maybeWebp(file);
        if (wbSize > 0) webpBytes += wbSize;
        return;
      }
      await fsp.mkdir(dir, { recursive: true });
      const url = `https://tile.openstreetmap.de/${z}/${x}/${y}.png`;
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': UA, Referer: 'https://tobilou.top/' },
            signal: AbortSignal.timeout(20000),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
          if (!buf.length) throw new Error('empty body');
          const tmp = `${file}.tmp-${process.pid}`;
          await fsp.writeFile(tmp, buf);
          await fsp.rename(tmp, file);
          bytes += buf.length;
          done++;
          // 下载完立刻生成 WebP
          const wbSize = await maybeWebp(file, true);
          if (wbSize > 0) webpBytes += wbSize;
          return;
        } catch (e) {
          lastErr = e;
          await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
        }
      }
      failed++;
      console.error(`失败 ${key}: ${lastErr?.message ?? lastErr}`);
    } catch (e) {
      failed++;
      console.error(`失败 ${key}: ${e.message}`);
    }
  };

  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, tiles.length) }, async () => {
    while (cursor < tiles.length) {
      const key = tiles[cursor++];
      await worker(key);
      if ((done + skipped) % 50 === 0) {
        process.stdout.write(`\r进度 ${done + skipped}/${tiles.length}  新下载 ${done}  跳过 ${skipped}  失败 ${failed}`);
      }
    }
  });
  await Promise.all(runners);
  process.stdout.write('\n');

  const manifestPath = path.join(outRoot, `.manifest-${slug}.json`);
  let existingTiles = [];
  try {
    const prev = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
    existingTiles = Array.isArray(prev.tiles) ? prev.tiles : [];
  } catch {
    // 首次运行
  }
  const allTiles = new Set([...existingTiles, ...tiles]);
  let totalBytes = 0;
  for (const key of allTiles) {
    const [z, x, y] = key.split('/');
    const st = await fsp.stat(path.join(outRoot, z, x, `${y}.png`)).catch(() => null);
    if (st) totalBytes += st.size;
  }

  const manifest = {
    slug,
    mode,
    minZoom,
    maxZoom,
    padding,
    radius,
    generatedAt: new Date().toISOString(),
    total: allTiles.size,
    bytes: totalBytes,
    webpQuality,
    lastRun: {
      tiles: tiles.length,
      downloaded: done,
      skipped,
      failed,
      bytes,
      webpConverted,
      webpBytes,
    },
    tiles: [...allTiles].sort(),
  };
  await fsp.mkdir(outRoot, { recursive: true });
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2));

  // 应用运行时读取的公开清单（只保留瓦片键，避免暴露本地路径/统计细节）
  const publicManifestPath = path.join(outRoot, 'manifest.json');
  await fsp.writeFile(
    publicManifestPath,
    JSON.stringify({ generatedAt: manifest.generatedAt, total: manifest.total, bytes: manifest.bytes, tiles: manifest.tiles })
  );

  console.log(`完成：新下载 ${done}，跳过 ${skipped}，失败 ${failed}`);
  console.log(`本次新增 PNG 体积：${(bytes / 1024 / 1024).toFixed(1)} MB`);
  console.log(`本次生成 WebP：${webpConverted} 张，${(webpBytes / 1024 / 1024).toFixed(2)} MB（q${webpQuality}）`);
  console.log(`本地瓦片累计：${allTiles.size} 张 PNG，${(totalBytes / 1024 / 1024).toFixed(1)} MB，目录：${outRoot}`);
  console.log(`清单：${manifestPath}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
