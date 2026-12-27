import { NextRequest, NextResponse } from 'next/server';
import { readTripGps } from '@/lib/trip-gps-server';
import { tripsBySlug } from '@/lib/trips-generated';

// 活动集：按行程懒加载 GPS 描点
// 点位体积大（单行程数十 KB），不随页面首屏/RSC 下发，由活动页按需拉取，
// 保证从旅行集点进行程时导航不被数据序列化拖慢

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!tripsBySlug[slug]) {
    return NextResponse.json({ success: false, error: 'Trip not found' }, { status: 404 });
  }

  const gps = await readTripGps(slug);
  return NextResponse.json({ success: true, gps });
}
