import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient, getSupabaseServiceClient } from '@/storage/database/supabase-client';
import { getStorage } from '@/lib/storage';
import { checkAdminPassword } from '@/lib/auth';

const storage = getStorage();

interface CacheEntry {
  photos: GalleryPhoto[];
  timestamp: number;
}
let cache: CacheEntry | null = null;
const CACHE_TTL_MS = 60_000;

function invalidateCache() {
  cache = null;
}

export interface GalleryPhoto {
  id: number;
  title: string;
  region_id: number;
  date: string;
  year: number;
  image_key: string;
  image_url: string;
  url?: string;
  category: string;
  is_yearly?: boolean;
  created_at: string;
  updated_at?: string;
  region?: { id: number; name: string; type: string };
}

const FALLBACK_PHOTOS: GalleryPhoto[] = [
  {
    id: 1,
    title: '元阳梯田',
    region_id: 124,
    date: '2026-01',
    year: 2026,
    image_key: 'assets/yunnan-025.jpg',
    image_url: '/assets/yunnan-025.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/TVaRw7iRq',
    category: '国内旅行',
    created_at: new Date().toISOString(),
    region: { id: 124, name: '云南', type: 'china' },
  },
  {
    id: 2,
    title: '新天鹅堡',
    region_id: 800,
    date: '2025-12',
    year: 2025,
    image_key: 'assets/germany-031.jpg',
    image_url: '/assets/germany-031.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/a9FuKhqcd',
    category: '国际旅行',
    created_at: new Date().toISOString(),
    region: { id: 800, name: '德国', type: 'world' },
  },
  {
    id: 3,
    title: '马特洪峰',
    region_id: 803,
    date: '2025-10',
    year: 2025,
    image_key: 'assets/europe-053.jpg',
    image_url: '/assets/europe-053.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/t2SsMNSu8',
    category: '国际旅行',
    created_at: new Date().toISOString(),
    region: { id: 803, name: '瑞士', type: 'world' },
  },
  {
    id: 4,
    title: '武功山',
    region_id: 113,
    date: '2025-09',
    year: 2025,
    image_key: 'assets/jiangxi-032.jpg',
    image_url: '/assets/jiangxi-032.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/36y3K2gm1',
    category: '国内旅行',
    created_at: new Date().toISOString(),
    region: { id: 113, name: '江西', type: 'china' },
  },
  {
    id: 5,
    title: '国清寺',
    region_id: 110,
    date: '2025-07',
    year: 2025,
    image_key: 'assets/zhejiang-003.jpg',
    image_url: '/assets/zhejiang-003.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/ghF4s7F9D',
    category: '国内旅行',
    created_at: new Date().toISOString(),
    region: { id: 110, name: '浙江', type: 'china' },
  },
  {
    id: 6,
    title: '千户苗寨',
    region_id: 123,
    date: '2025-05',
    year: 2025,
    image_key: 'assets/guizhou-036.jpg',
    image_url: '/assets/guizhou-036.jpg',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/1ylcTSRaI',
    category: '国内旅行',
    created_at: new Date().toISOString(),
    region: { id: 123, name: '贵州', type: 'china' },
  },
];

// ===== 只读 GET（公开，无鉴权） =====
export async function GET() {
  if (cache && Date.now() - cache.timestamp < CACHE_TTL_MS) {
    return NextResponse.json({ photos: cache.photos, cached: true });
  }

  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('gallery_photos')
      .select('*, region:regions(id, name, type)')
      .order('date', { ascending: false });

    if (error || !data || data.length === 0) {
      console.warn('[Gallery API] Supabase unavailable or empty, using fallback');
      return NextResponse.json({ photos: FALLBACK_PHOTOS, fallback: true });
    }

    const photosWithUrls = await Promise.all(
      data.map(async (photo: GalleryPhoto) => {
        try {
          const imageUrl = await storage.generatePresignedUrl({
            key: photo.image_key,
            expireTime: 2592000,
          });
          return { ...photo, image_url: imageUrl };
        } catch {
          return photo;
        }
      }),
    );

    cache = { photos: photosWithUrls, timestamp: Date.now() };
    return NextResponse.json({ photos: photosWithUrls });
  } catch (error) {
    console.warn('[Gallery API] Error:', (error as Error).message);
    return NextResponse.json({ photos: FALLBACK_PHOTOS, fallback: true });
  }
}

// ===== 写操作一律要求管理员密码 =====
async function requireAdmin(request: NextRequest): Promise<void | NextResponse> {
  // 兼容两种提交方式：JSON body 里的 password，或 querystring password
  const { searchParams } = new URL(request.url);
  let password = searchParams.get('password');

  if (!password && request.headers.get('content-type')?.includes('application/json')) {
    try {
      // 克隆 request 以免消耗 body 后原 handler 读不到
      const clone = request.clone();
      const body = await clone.json().catch(() => null);
      password = body?.password ?? null;
    } catch {
      // ignore
    }
  }

  const auth = checkAdminPassword(password);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }
}

export async function POST(request: NextRequest) {
  const authErr = await requireAdmin(request);
  if (authErr) return authErr;

  try {
    const body = await request.json();
    const { title, regionId, date, year, imageKey, imageUrl, url, category, isYearly } = body;
    if (!title || !regionId || !date || !year || !imageKey || !imageUrl || !category) {
      return NextResponse.json({ error: '缺少必要字段' }, { status: 400 });
    }

    const client = getSupabaseServiceClient();
    const { data, error } = await client
      .from('gallery_photos')
      .insert({
        title, region_id: regionId, date, year,
        image_key: imageKey, image_url: imageUrl,
        url: url || null, category, is_yearly: isYearly || false,
      })
      .select('*, region:regions(id, name, type)')
      .single();

    if (error) {
      console.error('添加照片失败:', error);
      return NextResponse.json({ error: '添加照片失败' }, { status: 500 });
    }

    invalidateCache();
    return NextResponse.json({ photo: data });
  } catch (error) {
    console.error('添加照片失败:', error);
    return NextResponse.json({ error: '添加照片失败' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authErr = await requireAdmin(request);
  if (authErr) return authErr;

  try {
    const body = await request.json();
    const { id, title, regionId, date, year, imageKey, imageUrl, url, category, isYearly } = body;
    if (!id || !title || !regionId || !date || !year || !imageKey || !imageUrl || !category) {
      return NextResponse.json({ error: '缺少必要字段' }, { status: 400 });
    }

    const client = getSupabaseServiceClient();
    const { data: oldPhoto } = await client.from('gallery_photos').select('image_key').eq('id', id).single();
    const { data, error } = await client
      .from('gallery_photos')
      .update({
        title, region_id: regionId, date, year,
        image_key: imageKey, image_url: imageUrl,
        url: url || null, category,
        is_yearly: isYearly || false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*, region:regions(id, name, type)')
      .single();

    if (error) {
      console.error('更新照片失败:', error);
      return NextResponse.json({ error: '更新照片失败' }, { status: 500 });
    }

    if (oldPhoto?.image_key && oldPhoto.image_key !== imageKey) {
      try { await storage.deleteFile({ fileKey: oldPhoto.image_key }); } catch { /* ignore */ }
    }

    invalidateCache();
    return NextResponse.json({ photo: data });
  } catch (error) {
    console.error('更新照片失败:', error);
    return NextResponse.json({ error: '更新照片失败' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authErr = await requireAdmin(request);
  if (authErr) return authErr;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: '缺少照片 ID' }, { status: 400 });

    const client = getSupabaseServiceClient();
    const { data: photo } = await client.from('gallery_photos').select('image_key').eq('id', id).single();
    const { error } = await client.from('gallery_photos').delete().eq('id', id);
    if (error) {
      console.error('删除照片失败:', error);
      return NextResponse.json({ error: '删除照片失败' }, { status: 500 });
    }

    if (photo?.image_key) {
      try { await storage.deleteFile({ fileKey: photo.image_key }); } catch { /* ignore */ }
    }

    invalidateCache();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('删除照片失败:', error);
    return NextResponse.json({ error: '删除照片失败' }, { status: 500 });
  }
}
