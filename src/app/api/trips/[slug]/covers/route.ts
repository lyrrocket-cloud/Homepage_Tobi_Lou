import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { getStorageRoot } from '@/lib/storage';
import { checkAdminPassword } from '@/lib/auth';

// 每日封面覆盖配置：存到 data/trips/<slug>/covers.json
// - GET 公开读取（所有访客都要用）
// - POST 需要管理员密码（与站内其他管理写操作一致）

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SLUG_RE = /^[A-Za-z0-9_-]{1,64}$/;
// 形如 trips/guangdong-hk/001.webp；禁止路径穿越
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,300}$/;

type Covers = Record<string, string>;

function coversFile(slug: string): string {
  return path.join(path.resolve(getStorageRoot()), 'trips', slug, 'covers.json');
}

function sanitizeCovers(input: unknown): Covers {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Covers = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^\d{1,3}$/.test(key)) continue;
    if (typeof value !== 'string' || !KEY_RE.test(value) || value.includes('..')) continue;
    out[key] = value;
  }
  return out;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ success: false, error: 'Invalid slug' }, { status: 400 });
  }

  try {
    const raw = await fs.readFile(coversFile(slug), 'utf8');
    return NextResponse.json(
      { success: true, covers: sanitizeCovers(JSON.parse(raw)) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return NextResponse.json(
        { success: true, covers: {} },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[Trip Covers] read failed:', error);
    return NextResponse.json({ success: false, error: '读取失败' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ success: false, error: 'Invalid slug' }, { status: 400 });
  }

  let body: { covers?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { covers?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const auth = checkAdminPassword(typeof body.password === 'string' ? body.password : null);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.message }, { status: auth.status });
  }

  const covers = sanitizeCovers(body.covers);
  const file = coversFile(slug);
  const tmp = `${file}.tmp`;

  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(covers, null, 2), 'utf8');
    await fs.rename(tmp, file);
    return NextResponse.json({ success: true, covers }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Trip Covers] write failed:', error);
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 });
  }
}
