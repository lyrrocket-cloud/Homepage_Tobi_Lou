import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import fs from 'fs';
import path from 'path';

const COOKIE_NAME = 'trip_admin_auth';

async function checkAuth() {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value === '1';
}

const CONTENT_DIR = path.join(process.cwd(), 'src', 'content', 'trips');

function getAllowedSlugs(): string[] {
  if (!fs.existsSync(CONTENT_DIR)) return [];
  return fs.readdirSync(CONTENT_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''));
}

function getJsonPath(slug: string): string {
  return path.join(CONTENT_DIR, `${slug}.json`);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  if (!(await checkAuth())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  if (!fs.existsSync(getJsonPath(slug))) {
    return NextResponse.json({ error: '未知 trip' }, { status: 404 });
  }
  try {
    const data = JSON.parse(fs.readFileSync(getJsonPath(slug), 'utf-8'));
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ error: '读取失败: ' + (err as Error).message }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  if (!(await checkAuth())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  if (!fs.existsSync(getJsonPath(slug))) {
    return NextResponse.json({ error: '未知 trip' }, { status: 404 });
  }
  try {
    const body = await request.json();
    const filePath = getJsonPath(slug);
    fs.writeFileSync(filePath, JSON.stringify(body, null, 2) + '\n', 'utf-8');
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: '保存失败: ' + (err as Error).message }, { status: 500 });
  }
}
