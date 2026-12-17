import type { TripData } from '@/lib/trips';

export interface TripHikingMetric {
  value: string;
  unit?: string;
}

export interface TripHikingNoteStats {
  distance?: TripHikingMetric;
  ascent?: TripHikingMetric;
}

export interface TripHikingNote {
  day: number; // 1-based，对应 Day 01
  kicker: string;
  title: string;
  // 未配置（如骑行/冲浪无里程数据）时整行统计不渲染
  stats?: TripHikingNoteStats;
  // 关联照片 key：活动集地图改用该照片的 GPS 描点；缺失或照片不存在时回退到按 Day 照片派生
  photo?: string;
}

// 打卡条目：用户自定义（不依赖 GPS 自动汇总），可指定分类/日期/关联照片
export interface TripCheckin {
  category: string; // 世界遗产 / 名山 / 酒店 / 美食 等，允许自定义
  title: string;
  date?: string;    // 可选，缺省用 day 对应日期或行程月份
  day?: number;     // 可选，1-based；缺省时按关联照片所在天推导
  photo?: string;   // 关联照片 key：活动集地图用该照片的 GPS 作为点位
  note?: string;    // 可选备注（一行）
}

// Trip 页可覆盖的设置（持久化到 data/trips/<slug>/settings.json）
export interface TripSettings {
  mainCover?: string;      // 首页/旅行集卡片封面（存储 key）
  title?: string;          // 标题
  location?: string;       // 地点文字
  category?: string;       // 影像集分类 ID：friend/family/work/personal，可逗号分隔
  startDate?: string;      // 开始日期 YYYY-MM-DD
  endDate?: string;        // 结束日期 YYYY-MM-DD
  covers?: Record<string, string>; // 每日封面，key 为 day.index
  hikingNotes?: TripHikingNote[];  // 按天配置的徒步说明卡片
  checkins?: TripCheckin[];        // 用户自定义打卡条目（活动集「打卡」区块）
}

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,300}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim();
  if (!key || key.includes('..') || !KEY_RE.test(key)) return undefined;
  return key;
}

function cleanMetric(value: unknown): TripHikingMetric | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const text =
    typeof raw.value === 'number'
      ? String(raw.value)
      : typeof raw.value === 'string'
        ? raw.value.trim()
        : '';
  if (!text || !/^\d{1,6}(?:\.\d{1,3})?$/.test(text)) return undefined;
  const unit = typeof raw.unit === 'string' ? raw.unit.trim().slice(0, 8) : '';
  return unit ? { value: text, unit } : { value: text };
}

function cleanHikingNotes(value: unknown): TripHikingNote[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const notes: TripHikingNote[] = [];
  const seenDays = new Set<number>();
  for (const item of value.slice(0, 30)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    const day = Number(raw.day);
    if (!Number.isInteger(day) || day < 1 || day > 99 || seenDays.has(day)) continue;
    const kicker = typeof raw.kicker === 'string' ? raw.kicker.trim().slice(0, 20) : '';
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
    const rawStats =
      raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats)
        ? (raw.stats as Record<string, unknown>)
        : null;
    const distance = rawStats ? cleanMetric(rawStats.distance) : undefined;
    const ascent = rawStats ? cleanMetric(rawStats.ascent) : undefined;
    // 关联照片容错：非法 key 直接丢弃，不影响该条活动的其他字段
    const photo = cleanKey(raw.photo);
    if (!title) continue;
    const stats: TripHikingNoteStats = {};
    if (distance) stats.distance = distance;
    if (ascent) stats.ascent = ascent;
    notes.push({
      day,
      kicker: kicker || '徒步',
      title,
      ...(distance || ascent ? { stats } : {}),
      ...(photo ? { photo } : {}),
    });
    seenDays.add(day);
  }
  return notes.length > 0 ? notes : undefined;
}

// 打卡条目清洗：标题缺失/非法则丢弃该条；分类缺省为「打卡」，其余字段容错丢弃
function cleanCheckins(value: unknown): TripCheckin[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const checkins: TripCheckin[] = [];
  for (const item of value.slice(0, 60)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
    if (!title) continue;
    const category =
      typeof raw.category === 'string' ? raw.category.trim().slice(0, 16) : '';
    const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 40) : '';
    const date = cleanDate(raw.date);
    const dayNumber = Number(raw.day);
    const day =
      Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 99 ? dayNumber : undefined;
    const photo = cleanKey(raw.photo);
    checkins.push({
      category: category || '打卡',
      title,
      ...(date ? { date } : {}),
      ...(day ? { day } : {}),
      ...(photo ? { photo } : {}),
      ...(note ? { note } : {}),
    });
  }
  return checkins.length > 0 ? checkins : undefined;
}

const TRIP_CATEGORY_IDS = ['friend', 'family', 'work', 'personal'] as const;
const TRIP_CATEGORY_LABELS: Record<string, string> = {
  朋友: 'friend',
  家庭: 'family',
  工作: 'work',
  个人: 'personal',
};

function cleanCategories(value: unknown): string | undefined {
  const text = Array.isArray(value)
    ? value.filter(item => typeof item === 'string').join(',')
    : typeof value === 'string'
      ? value
      : '';
  const ids = text
    .split(',')
    .map(item => item.trim())
    .map(item => TRIP_CATEGORY_LABELS[item] || item)
    .filter(item => (TRIP_CATEGORY_IDS as readonly string[]).includes(item));
  const unique = [...new Set(ids)];
  return unique.length > 0 ? unique.join(',') : undefined;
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

  const category = cleanCategories(raw.category);
  if (category) settings.category = category;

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

  const hikingNotes = cleanHikingNotes(raw.hikingNotes);
  if (hikingNotes) settings.hikingNotes = hikingNotes;

  const checkins = cleanCheckins(raw.checkins);
  if (checkins) settings.checkins = checkins;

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
