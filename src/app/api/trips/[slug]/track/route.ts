import { NextRequest, NextResponse } from 'next/server';
import { readTripTrack } from '@/lib/trip-gps-server';
import { tripsBySlug } from '@/lib/trips-generated';

// 活动集：按行程懒加载轨迹（track-dayN.json 合并成 FeatureCollection）
// 轨迹体积大（单行程数百 KB），不随页面首屏下发，由地图按需拉取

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

  const track = await readTripTrack(slug);
  return NextResponse.json({ success: true, track });
}
