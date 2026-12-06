#!/usr/bin/env node
// B 站视频解析：BV 号、分P、标题、封面，并校验 playurl 视频流。
// 输出可直接粘贴到 src/components/trip-page-client.tsx 的 TRIP_VIDEOS 结构。
//
// 示例：
//   node .trae/skills/new-trip/scripts/parse-bilibili.mjs \
//     --url "https://www.bilibili.com/video/BV1zaypzREPp" \
//     --url "https://b23.tv/xxxxxxx" \
//     --slug 202610CSHK

import path from 'node:path';
import {
  ROOT, parseArgs, argList, requireArg, printHelp, log, warn, fail,
  writeJson, dateTimeLocal,
} from './common.mjs';

const args = parseArgs();
if (args.help || args.h) {
  printHelp('B 站视频解析', [
    '必填：',
    '  --url <url>           视频链接，可重复传多次；支持 b23.tv 短链',
    '  --slug <slug>         行程 slug',
    '可选：',
    '  --short <text>        视频卡片短标题，可重复传，按顺序对应',
    '  --out <file>          输出，默认 data/trips/<slug>/videos.json',
    '  --no-check-stream     不请求 playurl 校验视频流',
  ]);
  process.exit(0);
}

const slug = requireArg(args, 'slug');
const urls = [...argList(args.url), ...argList(args.urls)].flatMap(value => String(value).split(',')).map(s => s.trim()).filter(Boolean);
if (!urls.length) fail('至少传一个 --url');

const shortOverrides = argList(args.short).map(String);
const checkStream = !args['no-check-stream'];

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const REFERER = 'https://www.bilibili.com/';
const HEADERS = { 'User-Agent': UA, Referer: REFERER };

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function resolveShortUrl(input) {
  let current = input;
  for (let i = 0; i < 5; i++) {
    const url = new URL(current);
    if (!/^b23\.tv$/i.test(url.hostname)) return current;
    const res = await fetch(current, {
      redirect: 'manual',
      headers: HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (![301, 302, 303, 307, 308].includes(res.status)) return current;
    const location = res.headers.get('location');
    if (!location) return current;
    current = new URL(location, current).href;
  }
  return current;
}

async function biliJson(url) {
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const json = await res.json();
  if (json.code !== 0) throw new Error(`${json.message || 'Bilibili API error'} (code ${json.code})`);
  return json.data;
}

const videos = [];

for (let index = 0; index < urls.length; index++) {
  const original = urls[index];
  try {
    const resolved = await resolveShortUrl(original);
    const bvid = (resolved.match(/BV[0-9A-Za-z]{10}/) || [])[0];
    if (!bvid) throw new Error('链接里找不到 BV 号');

    let page = 1;
    try {
      const p = new URL(resolved).searchParams.get('p');
      if (p) page = Math.max(1, Number(p) || 1);
    } catch {
      const p = resolved.match(/[?&]p=(\d+)/);
      if (p) page = Math.max(1, Number(p[1]) || 1);
    }

    const view = await biliJson(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`);
    const pages = Array.isArray(view.pages) ? view.pages : [];
    if (pages.length && page > pages.length) page = pages.length;
    const pageInfo = pages[page - 1] || {};
    const cid = pageInfo.cid || view.cid || 0;
    if (!cid) throw new Error('找不到 cid');

    const baseTitle = decodeEntities(view.title || pageInfo.part || bvid);
    const title = pages.length > 1 && pageInfo.part
      ? `${baseTitle} P${page} ${decodeEntities(pageInfo.part)}`
      : baseTitle;
    const short = shortOverrides[index] || decodeEntities(pageInfo.part || '').slice(0, 12) || title.slice(0, 12);
    const pic = String(view.pic || '').replace(/@.*$/, '').replace(/^http:\/\//, 'https://');
    const cover = pic ? `${pic}@480w_270h_1c.webp` : '';
    const embedUrl = `//player.bilibili.com/player.html?bvid=${bvid}&page=${page}&high_quality=1&danmaku=0&muted=0&autoplay=0`;

    let stream = { checked: false, ok: null, quality: null, note: '' };
    if (checkStream) {
      try {
        const play = await biliJson(
          `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=80&fnval=1&fourk=1`,
        );
        const streamUrl = play?.durl?.[0]?.url || '';
        stream = {
          checked: true,
          ok: Boolean(streamUrl),
          quality: play?.quality ?? null,
          note: streamUrl ? `host=${new URL(streamUrl).host}` : 'playurl 未返回 durl',
        };
      } catch (error) {
        stream = { checked: true, ok: false, quality: null, note: error.message };
      }
    }

    const note = page > 1
      ? '站点 /api/bilibili-stream 当前只按 bvid 解析默认 P；分P 背景流需扩展接口或使用 embedUrl。'
      : '';

    videos.push({
      bvid,
      page,
      cid,
      title,
      short,
      cover,
      embedUrl,
      stream,
      note,
    });
    log(`✓ ${bvid}  P${page}  ${title}  ${stream.checked ? (stream.ok ? '流可用' : `流失败: ${stream.note}`) : ''}`);
  } catch (error) {
    warn(`✗ ${original}: ${error.message}`);
  }
}

if (!videos.length) fail('所有 B 站链接都解析失败');

const outPath = path.resolve(ROOT, String(args.out || path.join('data', 'trips', slug, 'videos.json')));
await writeJson(outPath, {
  slug,
  generatedAt: dateTimeLocal(new Date()),
  videos,
});

log('\n========== B 站视频解析结果 ==========');
log(`输出：${outPath}`);
log(`视频：${videos.length} 条`);
for (const video of videos) {
  log(`  ${video.bvid} P${video.page}  ${video.short}`);
  if (video.note) warn(`    ⚠ ${video.note}`);
}

log('\n粘贴到 src/components/trip-page-client.tsx 的 TRIP_VIDEOS：\n');
log('const TRIP_VIDEOS = [');
for (const video of videos) {
  log('  {');
  log(`    bvid: '${video.bvid}',`);
  log(`    title: ${JSON.stringify(video.title)},`);
  log(`    short: ${JSON.stringify(video.short)},`);
  log(`    cover: ${JSON.stringify(video.cover)},`);
  log('  },');
}
log('];');
