import { NextRequest, NextResponse } from 'next/server';
import { isLocalStorage, readLocalFile } from '@/lib/storage';
import { ALLOWED_WIDTHS, getThumbnail } from '@/lib/thumbnails';

// 图片代理：本地存储模式 + 只读；生产环境不允许代理到任意外部 URL
// （dev 环境 IMAGE_PROXY_BASE 代理仅对本地请求生效，已在代码里做 NODE_ENV !== 'production' 守卫）

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const keyParts = (await params).key;
    // catch-all [...key] 返回 string[]，重新拼成路径
    const key = Array.isArray(keyParts) ? keyParts.join('/') : keyParts;

    if (!key || typeof key !== 'string') {
      clearTimeout(timeoutId);
      return NextResponse.json({ error: 'Bad key' }, { status: 400 });
    }

    // decodeURIComponent 失败 → 400
    let decodedKey: string;
    try {
      decodedKey = decodeURIComponent(key);
    } catch {
      clearTimeout(timeoutId);
      return NextResponse.json({ error: 'Invalid key encoding' }, { status: 400 });
    }

    // 基本非法字符拒绝（更多校验由 storage.ts resolveKey 做）
    if (
      decodedKey.includes('..') ||
      decodedKey.includes('\\') ||
      decodedKey.startsWith('/') ||
      /[\u0000-\u001f\u007f]/.test(decodedKey)
    ) {
      clearTimeout(timeoutId);
      return NextResponse.json({ error: 'Invalid image path' }, { status: 400 });
    }

    const ext = decodedKey.split('.').pop()?.toLowerCase() || 'jpg';
    const contentTypeMap: Record<string, string> = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
      gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
    };
    const contentType = contentTypeMap[ext] || 'image/jpeg';

    if (isLocalStorage()) {
      const widthParam = Number(request.nextUrl.searchParams.get('w'));
      const width = ALLOWED_WIDTHS.includes(widthParam) ? widthParam : 0;

      try {
        if (width) {
          const thumb = await getThumbnail(decodedKey, width);
          clearTimeout(timeoutId);
          return new NextResponse(new Uint8Array(thumb), {
            headers: {
              'Content-Type': 'image/webp',
              'Cache-Control': 'public, max-age=2592000, immutable',
              'Content-Disposition': 'inline',
              'X-Content-Type-Options': 'nosniff',
            },
          });
        }

        const buffer = await readLocalFile(decodedKey);
        clearTimeout(timeoutId);
        return new NextResponse(new Uint8Array(buffer), {
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=2592000, immutable',
            'Content-Disposition': 'inline',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      } catch {
        // dev 环境本地文件不存在 → 代理到 NAS 生产环境
        const proxyBase = process.env.IMAGE_PROXY_BASE;
        if (proxyBase && process.env.NODE_ENV !== 'production') {
          try {
            // 透传尺寸参数：否则 dev 环境拿到的永远是原图（本地缺失的 notes/ 图全部如此）
            const widthQuery = width ? `?w=${width}` : '';
            const proxyUrl = `${proxyBase.replace(/\/$/, '')}/api/image/${encodeURIComponent(decodedKey)}${widthQuery}`;
            const response = await fetch(proxyUrl, { signal: controller.signal });
            if (response.ok) {
              const buffer = await response.arrayBuffer();
              clearTimeout(timeoutId);
              return new NextResponse(new Uint8Array(buffer), {
                headers: {
                  'Content-Type': contentType,
                  'Cache-Control': 'public, max-age=2592000, immutable',
                  'Content-Disposition': 'inline',
                  'X-Content-Type-Options': 'nosniff',
                },
              });
            }
          } catch {
            // 代理失败则继续返回 404
          }
        }
        clearTimeout(timeoutId);
        return NextResponse.json(
          { error: '图片不存在', key: decodedKey },
          { status: 404 },
        );
      }
    }

    // 非本地存储模式：这条分支在 NAS 生产环境（STORAGE_TYPE=local）不会走到
    // 但保留 Supabase fallback，同时把文件大小和 ext 做严格校验
    const { getSupabaseClient } = await import('@/storage/database/supabase-client');
    const client = getSupabaseClient();
    const { data, error } = await client.storage.from('photos').download(decodedKey);
    clearTimeout(timeoutId);

    if (error || !data) {
      return NextResponse.json({ error: '图片加载失败' }, { status: 500 });
    }

    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    if (data.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: '图片文件过大（最大10MB）' }, { status: 413 });
    }

    return new NextResponse(data as Blob, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=2592000, immutable',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      return NextResponse.json({ error: '图片加载超时' }, { status: 504 });
    }
    console.error('[Image API] Unexpected error:', error);
    return NextResponse.json(
      { error: '图片加载失败', details: (error as Error).message },
      { status: 500 },
    );
  }
}
