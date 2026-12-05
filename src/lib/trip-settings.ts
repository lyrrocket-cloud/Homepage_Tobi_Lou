import type { TripData } from '@/lib/trips';

// Trip 页可覆盖的设置（持久化到 data/trips/<slug>/settings.json）
export interface TripSettings {
  mainCover?: string;      // 首页/旅行集卡片封面（存储 key）
  title?: string;          // 标题
  location?: string;       // 地点文字
  startDate?: string;      // 开始日期 YYYY-MM-DD
  endDate?: string;        // 结束日期 YYYY-MM-DD
  covers?: Record<string, string>; // 每日封面，key 为 day.index
}

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,300}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim();
  if (!key || key.includes('..') || !KEY_RE.test(key)) return undefined;
  return key;
}

function cleanDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const date = value.trim();
  if (!DATE_RE.test(date)) return undefined;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date;
}

// 清洗外部输入，防止路径穿越/非法日期；空值表示不覆盖
export function sanitizeTripSettings(input: unknown): TripSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const raw = input as Record<string, unknown>;
  const settings: TripSettings = {};

  if (typeof raw.title === 'string') {
    const title = raw.title.trim().slice(0, 80);
    if (title) settings.title = title;
  }
  if (typeof raw.location === 'string') {
    const location = raw.location.trim().slice(0, 120);
    if (location) settings.location = location;
  }

  const mainCover = cleanKey(raw.mainCover);
  if (mainCover) settings.mainCover = mainCover;

  let startDate = cleanDate(raw.startDate);
  let endDate = cleanDate(raw.endDate);
  if (startDate && endDate && startDate > endDate) {
    [startDate, endDate] = [endDate, startDate];
  }
  if (startDate) settings.startDate = startDate;
  if (endDate) settings.endDate = endDate;

  if (raw.covers && typeof raw.covers === 'object' && !Array.isArray(raw.covers)) {
    const covers: Record<string, string> = {};
    for (const [day, value] of Object.entries(raw.covers as Record<string, unknown>)) {
      if (!/^\d{1,3}$/.test(day)) continue;
      const key = cleanKey(value);
      if (key) covers[day] = key;
    }
    if (Object.keys(covers).length > 0) settings.covers = covers;
  }

  return settings;
}

// 把覆盖设置合并到原始 trip 数据（纯函数，客户端/服务端共用）
export function applyTripSettings(trip: TripData, settings: TripSettings): TripData {
  const days = trip.days.map(day => ({ ...day }));

  if (days.length > 0) {
    if (settings.startDate) days[0].date = settings.startDate;
    if (settings.endDate) days[days.length - 1].date = settings.endDate;
    for (const day of days) {
      const cover = settings.covers?.[String(day.index)];
      if (cover) day.cover = cover;
    }
  }

  return {
    ...trip,
    title: settings.title || trip.title,
    destination: settings.location || trip.destination,
    // 卡片月份跟随开始日期
    date: settings.startDate ? settings.startDate.slice(0, 7) : trip.date,
    cover: settings.mainCover || trip.cover,
    days,
  };
}

// 存储 key → 图片代理 URL
export function tripImageUrl(key?: string): string {
  if (!key) return '';
  if (key.startsWith('/api/image/') || key.startsWith('/assets/')) return key;
  return `/api/image/${encodeURIComponent(key)}`;
}
