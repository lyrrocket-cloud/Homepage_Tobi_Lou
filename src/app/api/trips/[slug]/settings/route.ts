import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { checkAdminPassword } from '@/lib/auth';
import { readTripSettings, writeTripSettings } from '@/lib/trip-settings-server';

// Trip 页设置：标题/地点/日期/主封面/每日封面
// - GET 公开读取（所有访客都要用）
// - POST 需要管理员密码

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SLUG_RE = /^[A-Za-z0-9_-]{1,64}$/;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ success: false, error: 'Invalid slug' }, { status: 400 });
  }

  const settings = await readTripSettings(slug);
  return NextResponse.json(
    { success: true, settings },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) {
    return NextResponse.json({ success: false, error: 'Invalid slug' }, { status: 400 });
  }

  let body: { settings?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { settings?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const auth = checkAdminPassword(typeof body.password === 'string' ? body.password : null);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.message }, { status: auth.status });
  }

  if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
    return NextResponse.json({ success: false, error: 'Invalid settings' }, { status: 400 });
  }

  try {
    const settings = await writeTripSettings(slug, body.settings);
    // 让首页、旅行集和行程页的服务端内容同步刷新
    revalidatePath('/');
    revalidatePath('/notes');
    revalidatePath('/activities');
    revalidatePath(`/trips/${slug}`);
    return NextResponse.json(
      { success: true, settings },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[Trip Settings] write failed:', error);
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 });
  }
}
