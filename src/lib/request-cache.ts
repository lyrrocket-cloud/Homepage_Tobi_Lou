/**
 * 客户端请求去重 + 短 TTL 缓存
 *
 * 解决首页多个组件同时 fetch('/api/gallery/photos') 的问题。
 * 同一个 URL 的并发请求只会真正发一次，后续请求直接复用 Promise 或缓存结果。
 *
 * 注意：这是**模块级**缓存，在 SPA 路由切换期间持续有效。
 * 对于带实时性要求的接口（如管理后台），调用方可传 disableCache 绕过。
 */

interface CacheItem<T = unknown> {
  data: T;
  timestamp: number;
}

const inflight = new Map<string, Promise<unknown>>();
const cache = new Map<string, CacheItem>();

const DEFAULT_TTL_MS = 30_000; // 30 秒（短 TTL，足够覆盖首屏并发请求，又不至于太陈旧）

export interface CachedFetchOptions {
  /** 缓存有效期（毫秒）。传 0 或负数则跳过缓存 */
  ttlMs?: number;
  /** 强制跳过缓存 */
  bypassCache?: boolean;
  /** 自定义请求头 */
  headers?: Record<string, string>;
}

export async function cachedFetch<T = unknown>(
  url: string,
  options: CachedFetchOptions = {}
): Promise<T> {
  const { ttlMs = DEFAULT_TTL_MS, bypassCache = false, headers } = options;
  const now = Date.now();

  // 1) 缓存命中
  if (!bypassCache && ttlMs > 0) {
    const hit = cache.get(url);
    if (hit && now - hit.timestamp < ttlMs) {
      return hit.data as T;
    }
  }

  // 2) 并发中，复用同一个 Promise（去重）
  const pending = inflight.get(url);
  if (pending && !bypassCache) {
    return pending as Promise<T>;
  }

  // 3) 发起新请求
  const req = fetch(url, { headers })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      // 只有成功结果才写入缓存
      if (ttlMs > 0) {
        cache.set(url, { data, timestamp: Date.now() });
      }
      return data as T;
    })
    .finally(() => {
      inflight.delete(url);
    });

  inflight.set(url, req);
  return req;
}

/** 手动清除某个 URL 的缓存（编辑/删除成功后调用） */
export function invalidateCache(url: string) {
  cache.delete(url);
}

/** 清除全部缓存 */
export function clearAllCache() {
  cache.clear();
  inflight.clear();
}
