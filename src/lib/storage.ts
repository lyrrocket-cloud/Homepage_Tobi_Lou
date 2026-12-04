import { S3Storage } from 'coze-coding-dev-sdk';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * 统一存储配置 —— 带路径穿越硬防护。
 */

export interface StorageClient {
  uploadFile(options: { fileContent: Buffer; fileName: string; contentType: string }): Promise<string>;
  generatePresignedUrl(options: { key: string; expireTime: number }): Promise<string>;
  deleteFile(options: { fileKey: string }): Promise<void>;
  listFiles(options: { prefix: string }): Promise<{ keys: string[]; isTruncated: boolean }>;
}

export function isLocalStorage(): boolean {
  return process.env.STORAGE_TYPE === 'local';
}

export function getStorageRoot(): string {
  return process.env.DATA_STORAGE_PATH || path.join(process.cwd(), 'data');
}

/** 允许的 key 扩展名白名单（存储里只放图片） */
const ALLOWED_KEY_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif']);

/**
 * 将 key 安全解析为绝对路径。
 * - 禁止路径穿越、绝对路径、反斜杠、控制字符
 * - 禁止写入非图片扩展名（.thumbs 缓存目录例外）
 * - 必须以 root 目录为前缀（严格前缀匹配，无相等比较）
 */
function resolveKey(key: string, { enforceImageExt = true }: { enforceImageExt?: boolean } = {}): string {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error(`Invalid storage key: empty`);
  }
  // 任何可疑字符都拒绝
  if (/[\\]|^\.\.?$|^\/|^\.\.\//.test(key)) {
    throw new Error(`Invalid storage key (traversal/abs): ${key}`);
  }
  // 阻止 ../ 与 .. 片段
  const parts = key.replace(/\\/g, '/').split('/');
  for (const p of parts) {
    if (p === '..' || p === '' || p === '.') {
      throw new Error(`Invalid storage key (traversal segment): ${key}`);
    }
  }
  // 控制字符或危险模式
  if (/[\u0000-\u001f\u007f]|\.\.\/|~\/|\$\(|`|\$\{/.test(key)) {
    throw new Error(`Invalid storage key (forbidden chars): ${key}`);
  }

  const root = path.resolve(getStorageRoot());
  const safeKey = key.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(root, safeKey);

  // 严格前缀：必须在 root 子目录内
  if (resolved === root || !resolved.startsWith(root + path.sep)) {
    throw new Error(`Invalid storage key (outside root): ${key}`);
  }

  // 扩展名白名单（.thumbs 缓存目录例外）
  if (enforceImageExt && !safeKey.startsWith('.thumbs/')) {
    const ext = path.extname(safeKey).slice(1).toLowerCase();
    if (!ALLOWED_KEY_EXTS.has(ext)) {
      throw new Error(`Invalid storage key (bad extension): ${ext}`);
    }
  }

  return resolved;
}

/** 本地存储模式下读取文件内容 */
export async function readLocalFile(key: string): Promise<Buffer> {
  return fs.readFile(resolveKey(key));
}

class LocalFileStorage implements StorageClient {
  async uploadFile({ fileContent, fileName }: { fileContent: Buffer; fileName: string; contentType: string }): Promise<string> {
    const filePath = resolveKey(fileName);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, fileContent);
    return fileName;
  }

  async generatePresignedUrl({ key }: { key: string; expireTime: number }): Promise<string> {
    const proxyBase = process.env.IMAGE_PROXY_BASE;
    try {
      await fs.access(resolveKey(key));
      return `/api/image/${encodeURIComponent(key)}`;
    } catch {
      if (proxyBase) {
        return `${proxyBase.replace(/\/$/, '')}/api/image/${encodeURIComponent(key)}`;
      }
      throw new Error(`Invalid storage key: ${key}`);
    }
  }

  async deleteFile({ fileKey }: { fileKey: string }): Promise<void> {
    try {
      await fs.unlink(resolveKey(fileKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  async listFiles({ prefix }: { prefix: string }): Promise<{ keys: string[]; isTruncated: boolean }> {
    const root = path.resolve(getStorageRoot());
    const baseDir = resolveKey(prefix || '.', { enforceImageExt: false });
    const keys: string[] = [];

    const walk = async (dir: string) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else {
          keys.push(path.relative(root, fullPath).split(path.sep).join('/'));
        }
      }
    };

    try {
      await walk(baseDir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    return { keys, isTruncated: false };
  }
}

let storageInstance: StorageClient | null = null;

export function getStorage(): StorageClient {
  if (!storageInstance) {
    storageInstance = isLocalStorage()
      ? new LocalFileStorage()
      : (new S3Storage({
          endpointUrl: process.env.COZE_BUCKET_ENDPOINT_URL || '',
          accessKey: '',
          secretKey: '',
          bucketName: process.env.COZE_BUCKET_NAME || '',
          region: 'cn-beijing',
        }) as unknown as StorageClient);
  }
  return storageInstance;
}
