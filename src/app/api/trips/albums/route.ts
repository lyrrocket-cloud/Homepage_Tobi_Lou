import { NextResponse } from 'next/server';
import { tripEntries } from '@/lib/trips-generated';
import { applyTripSettings } from '@/lib/trip-settings';
import { readTripSettings } from '@/lib/trip-settings-server';

// 相册由行程注册表 + 各行程 settings 自动派生，需按请求读取
export const dynamic = 'force-dynamic';

export interface TripAlbumSummary {
  slug: string;
  title: string;
  location: string;
  category: string;
  cover: string;
  year: number;
  // 行程起始月份（YYYY-MM），与手动照片的 date 字段同格式，用于排序与展示
  date: string;
  photoCount: number;
}

// 每个有照片的行程生成一个相册；无照片的行程不生成
export async function GET() {
  const albums = (
    await Promise.all(
      tripEntries.map(async entry => {
        const settings = await readTripSettings(entry.slug);
        const merged = applyTripSettings(entry.trip, settings);
        const photoCount = merged.days.reduce(
          (total, day) => total + (day.photos?.length ?? 0),
          0,
        );
        if (photoCount === 0) return null;

        const firstPhoto = merged.days.flatMap(day => day.photos ?? [])[0];
        const cover = merged.cover || firstPhoto;
        if (!cover) return null;

        const startDate = merged.days[0]?.date || (merged.date ? `${merged.date}-01` : '');
        const year = Number(startDate.slice(0, 4));
        if (!Number.isInteger(year) || year <= 0) return null;

        return {
          slug: entry.slug,
          title: merged.title,
          location: merged.destination || '',
          category: settings.category || '',
          cover,
          year,
          date: startDate.slice(0, 7),
          photoCount,
        };
      }),
    )
  ).filter((album): album is TripAlbumSummary => album !== null);

  return NextResponse.json({ success: true, albums });
}
