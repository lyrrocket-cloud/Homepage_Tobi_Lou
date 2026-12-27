export interface TripGpsPoint {
  photo: string;
  file: string;
  source: string;
  time: string;
  lat: number;
  lng: number;
  gpsSource: string;
  day?: number;
}

// 活动视图按天剔除的描点：这些照片的 GPS 落在航路上/市区，会把取景拉出轨迹范围。
// 仅活动视图使用；照片页与打卡视图保留全部点位。
export const TRIP_ACTIVITY_HIDDEN_PHOTOS: Record<string, Record<number, readonly string[]>> = {
  // 202610CSHK Day3: 063/064/065；Day5: 098（市区远点）
  '202610CSHK': { 3: ['063.webp', '064.webp', '065.webp'], 5: ['098.webp'] },
  // 001/007/014 为机上航拍/机舱照，GPS 在海上或上海
  '202606JEJU': { 1: ['001.webp', '007.webp', '014.webp'] },
  // 049 为返程航班落地前航拍，GPS 在上海
  '202605WN': { 5: ['049.webp'] },
};

export function isActivityHiddenPhoto(slug: string, day: number, photo: string): boolean {
  const list = TRIP_ACTIVITY_HIDDEN_PHOTOS[slug]?.[day];
  if (!list?.length) return false;
  return list.includes(photo.split('/').pop() ?? '');
}

export interface TripGpsDay {
  index: number;
  date: string;
  count: number;
  gpsCount: number;
  bbox: [number, number, number, number];
  points: TripGpsPoint[];
}

export interface TripTrackLine {
  type: 'LineString';
  coordinates: Array<[number, number] | [number, number, number]>;
}

export interface TripTrackFeature {
  type: 'Feature';
  properties?: Record<string, unknown>;
  geometry: TripTrackLine;
}

export interface TripTrackData {
  type: 'FeatureCollection';
  name?: string;
  features: TripTrackFeature[];
}

export interface TripGpsData {
  trip: string;
  generatedAt?: string;
  sourceDir?: string;
  stats?: {
    totalPhotos: number;
    withGps: number;
    gpsRatio: number;
    gpsSource: Record<string, number>;
    byDay: Array<{ day: number; date: string; count: number; bbox: number[] }>;
    outliers: Array<{
      day: number;
      km: number;
      from: string;
      to: string;
      fromTime: string;
      toTime: string;
    }>;
  };
  days: TripGpsDay[];
}

// 活动关联照片 → GPS：在指定 Day 的点位里按完整 key 或文件名匹配；
// 匹配不到（照片不存在 / 无 GPS）时返回 undefined，调用方回退到按 Day 照片派生的原行为
export function findPhotoGpsPoint(
  gps: TripGpsData | null | undefined,
  day: number,
  photo: string | undefined,
): TripGpsPoint | undefined {
  const target = photo?.trim();
  if (!target) return undefined;
  const name = target.split('/').pop() ?? '';
  for (const item of gps?.days ?? []) {
    if (item.index !== day) continue;
    return item.points.find(
      point => point.photo === target || (name !== '' && point.photo.split('/').pop() === name),
    );
  }
  return undefined;
}

// 打卡条目关联照片 → GPS：不限 Day，按完整 key 或文件名在所有天里查找（照片即坐标来源）；
// 返回点的 day 为照片所在天，调用方据此决定描点归属
export function findPhotoGpsPointByKey(
  gps: TripGpsData | null | undefined,
  photo: string | undefined,
): TripGpsPoint | undefined {
  const target = photo?.trim();
  if (!target) return undefined;
  const name = target.split('/').pop() ?? '';
  for (const day of gps?.days ?? []) {
    const point = day.points.find(
      item => item.photo === target || (name !== '' && item.photo.split('/').pop() === name),
    );
    if (point) return { ...point, day: day.index };
  }
  return undefined;
}
