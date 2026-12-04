import { NextRequest, NextResponse } from 'next/server';
import { getStorage, isLocalStorage } from '@/lib/storage';
import { prewarmThumbnails } from '@/lib/thumbnails';
import { checkAdminPassword } from '@/lib/auth';

const storage = getStorage();

// 允许的图片 MIME —— 严格收敛，任何其它类型一律拒绝
const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
]);

// 允许的扩展名白名单（双重校验，防止 MIME 伪造）
const ALLOWED_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif']);

// 单文件大小上限（10MB）
const MAX_FILE_SIZE = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  // ===== 鉴权：必须带管理员密码 =====
  const formData = await request.formData();
  const password = formData.get('password') as string | null;
  const auth = checkAdminPassword(password);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.message },
      { status: auth.status },
    );
  }

  try {
    const file = formData.get('file') as File;
    if (!file) {
      return NextResponse.json({ error: '没有找到上传的文件' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `文件大小不合法（0 或超过 ${MAX_FILE_SIZE / 1024 / 1024}MB）` },
        { status: 400 },
      );
    }

    // MIME 白名单
    if (!ALLOWED_MIMES.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: '不支持的文件类型' },
        { status: 400 },
      );
    }

    // 扩展名白名单（双重校验）
    const origExt = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTS.has(origExt)) {
      return NextResponse.json(
        { error: '不支持的文件扩展名' },
        { status: 400 },
      );
    }

    // 生成文件名（固定使用白名单内扩展名 + 随机串，彻底丢弃原始文件名）
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const safeExt = origExt === 'jpg' ? 'jpg' : origExt; // 保留 jpg/jpeg 的原值
    const fileName = `gallery/${timestamp}-${randomStr}.${safeExt}`;

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const actualKey = await storage.uploadFile({
      fileContent: buffer,
      fileName,
      contentType: file.type,
    });

    if (isLocalStorage()) {
      await prewarmThumbnails(actualKey);
    }

    const signedUrl = await storage.generatePresignedUrl({
      key: actualKey,
      expireTime: 2592000,
    });

    return NextResponse.json({
      success: true,
      url: signedUrl,
      key: actualKey,
      fileName,
    });
  } catch (error) {
    console.error('上传失败:', error);
    return NextResponse.json({ error: '上传失败' }, { status: 500 });
  }
}

// 旧的 GET 获取签名 URL 接口：同样加鉴权（防止被探测）
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const password = searchParams.get('password');
  const auth = checkAdminPassword(password);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }

  const key = searchParams.get('key');
  if (!key) {
    return NextResponse.json({ error: '缺少文件 key' }, { status: 400 });
  }

  try {
    const signedUrl = await storage.generatePresignedUrl({
      key,
      expireTime: 2592000,
    });
    return NextResponse.json({ success: true, url: signedUrl });
  } catch (error) {
    console.error('获取签名 URL 失败:', error);
    return NextResponse.json({ error: '获取签名 URL 失败' }, { status: 500 });
  }
}
