import type { Metadata } from 'next';
import {
  ActivitiesPageClient,
  type ActivityCheckinPayload,
  type ActivityItemPayload,
  type ActivityTripPayload,
} from '@/components/activities-page-client';
import { applyTripSettings } from '@/lib/trip-settings';
import { readTripSettings } from '@/lib/trip-settings-server';
import { readTripGps } from '@/lib/trip-gps-server';
import {
  isActivityHiddenPhoto,
  findPhotoGpsPoint,
  findPhotoGpsPointByKey,
} from '@/lib/trip-gps';
import { tripEntries } from '@/lib/trips-generated';

export const metadata: Metadata = {
  title: '活动集',
  description: '按运动与打卡两个视角汇总旅行集：徒步、骑行、桨板等户外活动轨迹，以及各行程的照片打卡点位。',
};

// 活动说明与 GPS 数据保存在 data/trips/<slug>/ 下，需按请求读取
export const dynamic = 'force-dynamic';

export default async function ActivitiesPage() {
  // 数据全部从旅行集派生：新增行程 / 活动说明卡 / 自定义打卡 / 轨迹文件后自动出现
  const derived = await Promise.all(
    tripEntries.map(async (entry, index) => {
      const [settings, gps] = await Promise.all([
        readTripSettings(entry.slug),
        readTripGps(entry.slug),
      ]);
      return { entry, index, settings, gps };
    }),
  );

  const trips: ActivityTripPayload[] = [];
  const activities: ActivityItemPayload[] = [];
  const checkins: ActivityCheckinPayload[] = [];

  for (const { entry, index, settings, gps } of derived) {
    const trip = applyTripSettings(entry.trip, settings);
    const points = (gps?.days ?? []).flatMap(day =>
      day.points.map(point => ({
        lat: point.lat,
        lng: point.lng,
        day: day.index,
        hidden: isActivityHiddenPhoto(entry.slug, day.index, point.photo) || undefined,
      })),
    );

    trips.push({
      index,
      slug: entry.slug,
      title: trip.title,
      location: trip.destination ?? '',
      date: (trip.days[0]?.date ?? trip.date).slice(0, 10),
      cover: trip.cover ?? '',
      dayCount: trip.days.length,
      points,
    });

    for (const [noteIndex, note] of (settings.hikingNotes ?? []).entries()) {
      const day = trip.days.find(item => item.index === note.day);
      // 关联了照片且能取到 GPS 时，活动描点改用该照片的坐标；否则沿用按 Day 照片派生的逻辑
      const linked = findPhotoGpsPoint(gps, note.day, note.photo);
      activities.push({
        // 同一行程同一天可能配多条活动：加下标保证 key 唯一
        key: `${entry.slug}-${note.day}-${noteIndex}`,
        type: note.kicker,
        title: note.title,
        tripTitle: trip.title,
        tripIndex: index,
        location: trip.destination ?? '',
        date: (day?.date ?? trip.date).slice(0, 10),
        day: note.day,
        cover: trip.cover ?? '',
        distance: note.stats?.distance,
        ascent: note.stats?.ascent,
        // 关联照片优先作为卡片封面；gps 为该照片解析到的坐标（缺失时回退按 Day 照片派生）
        photo: note.photo,
        gps: linked ? { lat: linked.lat, lng: linked.lng } : undefined,
        href: `/trips/${entry.slug}?view=activities`,
      });
    }

    // 打卡：用户自定义条目，坐标来自关联照片的 GPS（未关联/无 GPS 时该条在地图上无点位）
    for (const [checkinIndex, checkin] of (settings.checkins ?? []).entries()) {
      const day = checkin.day
        ? trip.days.find(item => item.index === checkin.day)
        : undefined;
      const linked = findPhotoGpsPointByKey(gps, checkin.photo);
      const tripFirstDate = (trip.days[0]?.date ?? trip.date).slice(0, 10);
      checkins.push({
        key: `${entry.slug}-checkin-${checkinIndex}`,
        category: checkin.category,
        title: checkin.title,
        note: checkin.note,
        tripTitle: trip.title,
        tripIndex: index,
        location: trip.destination ?? '',
        // 日期优先级：显式日期 → 第几天对应日期 → 行程月份
        date:
          checkin.date ||
          (day ? day.date.slice(0, 10) : tripFirstDate.slice(0, 7)),
        photo: checkin.photo ?? '',
        gps: linked ? { lat: linked.lat, lng: linked.lng } : undefined,
        cover: trip.cover ?? '',
      });
    }
  }

  checkins.sort((a, b) => b.date.localeCompare(a.date));

  return (
    <ActivitiesPageClient trips={trips} activities={activities} checkins={checkins} />
  );
}
