// Trip 数据类型定义

export interface TripDayStats {
  distance?: number;    // km
  elevation?: number;   // m
  photos?: number;
  steps?: number;
}

export interface TripDay {
  index: number;
  title: string;
  subtitle?: string;
  date: string;          // ISO 格式 "2019-05-10"
  coords: [number, number];  // [lng, lat]
  stats?: TripDayStats;
  cover?: string;
  photos?: string[];     // 图片 URL 数组
  video?: { embedUrl: string; title?: string };
  trail?: [number, number][]; // 可选的徒步轨迹点 [[lng, lat], ...]
  body?: string;          // 正文（简单 HTML/Markdown 文本）
}

export interface TripStats {
  distance?: number;      // km
  elevation?: number;     // m
  steps?: number;
  days?: number;
  countries?: number;
}

export interface TripProjectionConfig {
  center: [number, number];  // [lng, lat]
  scale: number;
}

export interface TripData {
  slug: string;
  title: string;
  subtitle?: string;
  date: string;             // "2019-05"
  destination?: string;
  cover?: string;
  stats?: TripStats;
  projection?: TripProjectionConfig;
  // 可选的 trip-level 轨迹（总路线，覆盖所有 days）
  route?: [number, number][];   // [[lng, lat], ...] 按 day 顺序连接
  days: TripDay[];
}

// Trip 索引（首页列表 + 路由入口）
export const tripsIndex: TripData[] = [
  // 先留空，第一个冰岛 trip 数据稍后补
];

// 从 slug 加载 trip 数据（静态 JSON，放在 content/trips/ 目录下）
export function getTripBySlug(slug: string): TripData | undefined {
  return tripsIndex.find(t => t.slug === slug);
}

export function getAllTripSlugs(): string[] {
  return tripsIndex.map(t => t.slug);
}

// 格式化日期
export function formatTripDate(dateStr: string): string {
  if (!dateStr) return '';
  const [year, month] = dateStr.split('-');
  if (!year || !month) return dateStr;
  return `${year}年${month}月`;
}
