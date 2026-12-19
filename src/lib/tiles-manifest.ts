/**
 * 本地瓦片清单的唯一入口。
 *
 * 清单（public/tiles/manifest.json）约 35KB / 2400+ 条，是活动集地图的前置请求。
 * next.config.ts 只对带 ?v= 的清单下发 `public, max-age=604800, immutable`，
 * 不带版本参数的旧链接仍落到 no-cache，避免历史页面被长缓存卡住。
 *
 * 版本号取清单 tiles 的内容哈希前 8 位，scripts/download-trip-tiles.mjs 重写清单时
 * 会自动更新下面的常量：瓦片更新 → 版本参数变化 → 用户下次进入即拿到新清单，
 * 不需要等 max-age 过期。
 */
export const TILES_MANIFEST_VERSION = 'ab59ed33';

export const TILES_MANIFEST_URL = `/tiles/manifest.json?v=${TILES_MANIFEST_VERSION}`;
