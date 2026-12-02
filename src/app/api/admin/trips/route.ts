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

function listJsonFiles(): string[] {
  if (!fs.existsSync(CONTENT_DIR)) return [];
  return fs.readdirSync(CONTENT_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''))
    .sort();
}

function readTrip(slug: string) {
  return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, `${slug}.json`), 'utf-8'));
}

export async function GET() {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  try {
    const slugs = listJsonFiles();
    const trips = slugs.map(slug => {
      try {
        const t = readTrip(slug);
        return {
          slug,
          title: t.title,
          destination: t.destination || '',
          date: t.date || '',
          cover: t.cover || '',
          dayCount: (t.days || []).length,
          photoCount: (t.days || []).reduce((sum: number, d: any) => sum + (d.photos?.length || 0), 0),
        };
      } catch {
        return { slug, title: slug, destination: '', date: '', cover: '', dayCount: 0, photoCount: 0 };
      }
    });
    return NextResponse.json({ trips });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await checkAuth())) {
    return NextResponse.json({ error: '未授权' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const slug = (body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!slug) return NextResponse.json({ error: 'slug 必填' }, { status: 400 });

    const filePath = path.join(CONTENT_DIR, `${slug}.json`);
    if (fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'slug 已存在' }, { status: 409 });
    }

    const title = body.title || slug;
    const newTrip = {
      slug,
      title,
      subtitle: body.subtitle || '',
      date: body.date || new Date().toISOString().slice(0, 7),
      destination: body.destination || '',
      cover: body.cover || '',
      stats: body.stats,
      projection: body.projection,
      days: [],
    };

    fs.mkdirSync(CONTENT_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(newTrip, null, 2) + '\n', 'utf-8');
    return NextResponse.json({ ok: true, slug, filePath });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
