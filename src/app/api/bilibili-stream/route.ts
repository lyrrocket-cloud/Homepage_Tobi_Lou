import { NextRequest, NextResponse } from 'next/server';

// B 站视频代理：服务端解析 playurl（匿名最高 720P），再以同源流转发给 <video>。
// 这样前端可用原生 video 控制 muted，切换静音不会重载视频。

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const REFERER = 'https://www.bilibili.com/';
const BVID_RE = /^BV[0-9A-Za-z]{10}$/;

const META_TTL = 60 * 60 * 1000;
const STREAM_TTL = 30 * 60 * 1000;

const cidCache = new Map<string, { cid: number; ts: number }>();
const streamCache = new Map<string, { url: string; ts: number }>();

async function biliJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Referer: REFERER },
    signal,
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`bilibili http ${res.status}`);
  const json = (await res.json()) as { code: number; message?: string; data: T };
  if (json.code !== 0) throw new Error(json.message || `bilibili code ${json.code}`);
  return json.data;
}

async function resolveCid(bvid: string, signal: AbortSignal): Promise<number> {
  const cached = cidCache.get(bvid);
  if (cached && Date.now() - cached.ts < META_TTL) return cached.cid;

  const data = await biliJson<{ cid: number }>(
    `https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`,
    signal,
  );
  if (!data?.cid) throw new Error('cid not found');
  cidCache.set(bvid, { cid: data.cid, ts: Date.now() });
  return data.cid;
}

async function resolveStreamUrl(bvid: string, signal: AbortSignal): Promise<string> {
  const cached = streamCache.get(bvid);
  if (cached && Date.now() - cached.ts < STREAM_TTL) return cached.url;

  const cid = await resolveCid(bvid, signal);
  // fnval=1 → 单文件 MP4（含音轨），可直接交给原生 video 播放
  const data = await biliJson<{ durl?: { url?: string }[] }>(
    `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=80&fnval=1&fourk=1`,
    signal,
  );
  const url = data?.durl?.[0]?.url;
  if (!url) throw new Error('playurl not found');
  streamCache.set(bvid, { url, ts: Date.now() });
  return url;
}

function fetchMedia(url: string, range: string | null, signal: AbortSignal) {
  return fetch(url, {
    headers: {
      'User-Agent': UA,
      Referer: REFERER,
      ...(range ? { Range: range } : {}),
    },
    signal,
    cache: 'no-store',
  });
}

export async function GET(request: NextRequest) {
  const bvid = request.nextUrl.searchParams.get('bvid') || '';
  if (!BVID_RE.test(bvid)) {
    return NextResponse.json({ error: 'Invalid bvid' }, { status: 400 });
  }

  const range = request.headers.get('range');

  try {
    let url = await resolveStreamUrl(bvid, AbortSignal.timeout(8000));
    let upstream = await fetchMedia(url, range, request.signal);

    // 签名地址过期 → 刷新一次
    if (upstream.status === 403) {
      streamCache.delete(bvid);
      url = await resolveStreamUrl(bvid, AbortSignal.timeout(8000));
      upstream = await fetchMedia(url, range, request.signal);
    }

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { error: '视频加载失败', status: upstream.status },
        { status: 502 },
      );
    }
    if (!upstream.body) {
      return NextResponse.json({ error: '视频流为空' }, { status: 502 });
    }

    const headers = new Headers({
      'Content-Type': upstream.headers.get('content-type') || 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const key of ['content-length', 'content-range', 'last-modified', 'etag']) {
      const value = upstream.headers.get(key);
      if (value) headers.set(key, value);
    }

    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    console.error('[Bilibili Stream]', error);
    return NextResponse.json(
      { error: '视频加载失败', details: (error as Error).message },
      { status: 502 },
    );
  }
}
