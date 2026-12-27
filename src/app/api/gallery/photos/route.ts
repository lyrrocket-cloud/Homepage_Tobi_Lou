import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient, getSupabaseServiceClient } from '@/storage/database/supabase-client';
import { getStorage } from '@/lib/storage';
import { checkAdminPassword } from '@/lib/auth';

const storage = getStorage();

/**
 * 首页地图/打卡列表只需要少量字段（约 40KB），而完整记录带 image_key、
 * created_at 等冗余字段（约 78KB）。命中 ?compact=1 时按精简结构返回，
 * 减少经 frp 隧道传到浏览器的字节数。管理后台等仍拿完整结构。
 */
function toCompactPhoto(photo: GalleryPhoto) {
  return {
    id: photo.id,
    title: photo.title,
    region_id: photo.region_id,
    date: photo.date,
    is_yearly: photo.is_yearly,
    image_url: photo.image_url,
    region: photo.region,
  };
}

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
    image_key: 'photos/yunnan-025.webp',
    image_url: '/api/image/photos%2Fyunnan-025.webp',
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
    image_key: 'photos/germany-031.webp',
    image_url: '/api/image/photos%2Fgermany-031.webp',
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
    image_key: 'photos/europe-053.webp',
    image_url: '/api/image/photos%2Feurope-053.webp',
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
    image_key: 'photos/jiangxi-032.webp',
    image_url: '/api/image/photos%2Fjiangxi-032.webp',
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
    image_key: 'photos/zhejiang-003.webp',
    image_url: '/api/image/photos%2Fzhejiang-003.webp',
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
    image_key: 'photos/guizhou-036.webp',
    image_url: '/api/image/photos%2Fguizhou-036.webp',
    url: 'https://lyrrocket.quickconnect.cn/mo/sharing/1ylcTSRaI',
    category: '国内旅行',
    created_at: new Date().toISOString(),
    region: { id: 123, name: '贵州', type: 'china' },
  },
];

// 把数据库异常翻译成「可操作」的错误：区分部署缺配置 / 超时 / 暂时不可用，
// 避免管理面板只显示一句无从下手的「读取失败」
function describeDbError(error: unknown): { status: number; code: string; message: string } {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');

  if (/is not set|not configured/i.test(raw)) {
    return {
      status: 500,
      code: 'DB_NOT_CONFIGURED',
      message: `服务端缺少数据库配置（${raw}），请检查部署环境变量后重启服务`,
    };
  }
  if (/timeout|timed out|ETIMEDOUT|abort/i.test(raw)) {
    return { status: 503, code: 'DB_TIMEOUT', message: '数据库连接超时，请稍后重试' };
  }
  return {
    status: 503,
    code: 'DB_UNAVAILABLE',
    message: `数据库暂时不可用：${raw || '未知错误'}`,
  };
}

// ===== 只读 GET（公开，无鉴权） =====
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const compact = params.get('compact') === '1';
  // scope=db：管理后台专用，只返回数据库真实数据，绝不返回演示用的 fallback，
  // 否则后台会显示出可点删除、但数据库里并不存在的「幽灵照片」
  const dbOnly = params.get('scope') === 'db';
  const reply = (payload: Record<string, unknown>) =>
    NextResponse.json(
      compact
        ? { ...payload, photos: (payload.photos as GalleryPhoto[]).map(toCompactPhoto) }
        : payload,
    );

  if (!dbOnly && cache && Date.now() - cache.timestamp < CACHE_TTL_MS) {
    return reply({ photos: cache.photos, cached: true });
  }

  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('gallery_photos')
      .select('*, region:regions(id, name, type)')
      .order('date', { ascending: false });

    if (error) {
      console.error('[Gallery API] 读取照片失败:', error);
      if (dbOnly) {
        const info = describeDbError(error);
        return NextResponse.json({ error: info.message, code: info.code }, { status: info.status });
      }
      return reply({ photos: FALLBACK_PHOTOS, fallback: true });
    }

    // 数据库里确实没有照片时返回空数组；不能回退到 fallback，
    // 否则删空后会凭空出现 6 张删不掉的演示照片
    if (!data || data.length === 0) {
      console.warn('[Gallery API] gallery_photos 为空');
      if (!dbOnly) cache = { photos: [], timestamp: Date.now() };
      return reply({ photos: [] });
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

    if (!dbOnly) cache = { photos: photosWithUrls, timestamp: Date.now() };
    return reply({ photos: photosWithUrls });
  } catch (error) {
    console.error('[Gallery API] 读取照片异常:', error);
    if (dbOnly) {
      const info = describeDbError(error);
      return NextResponse.json({ error: info.message, code: info.code }, { status: info.status });
    }
    return reply({ photos: FALLBACK_PHOTOS, fallback: true });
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
    const id = Number(searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: '缺少照片 ID' }, { status: 400 });
    }

    const client = getSupabaseServiceClient();
    // .select() 让 PostgREST 回传被删除的行：删除 0 行说明记录已不存在，
    // 不能再当作成功返回，否则前端「删了但没删掉」完全无感知
    const { data: deleted, error } = await client
      .from('gallery_photos')
      .delete()
      .eq('id', id)
      .select('image_key');

    if (error) {
      console.error(`[Gallery API] 删除照片失败 id=${id}:`, error);
      return NextResponse.json(
        { error: `删除照片失败：${error.message}` },
        { status: 500 },
      );
    }

    if (!deleted || deleted.length === 0) {
      console.warn(`[Gallery API] 删除照片未命中任何记录 id=${id}（可能已被删除）`);
      invalidateCache();
      return NextResponse.json(
        { error: '照片不存在或已删除', code: 'NOT_FOUND' },
        { status: 404 },
      );
    }

    const imageKey = (deleted[0] as { image_key?: string }).image_key;
    if (imageKey) {
      try {
        await storage.deleteFile({ fileKey: imageKey });
      } catch (storageError) {
        // 图片文件删不掉不影响记录删除，只记录日志便于排查
        console.warn(`[Gallery API] 删除图片文件失败 key=${imageKey}:`, storageError);
      }
    }

    invalidateCache();
    console.log(`[Gallery API] 删除照片成功 id=${id} key=${imageKey ?? '-'}`);
    return NextResponse.json({ success: true, id });
  } catch (error) {
    const info = describeDbError(error);
    console.error('删除照片失败:', error);
    return NextResponse.json({ error: `删除照片失败：${info.message}`, code: info.code }, { status: 500 });
  }
}
