'use client';

import { useState, useEffect } from 'react';
import { use } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { TripData, TripDay } from '@/lib/trips';

export default function TripAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [authed, setAuthed] = useState(false);
  const [password, setPassword] = useState('');
  const [trip, setTrip] = useState<TripData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string>('');

  // 检查 auth + 加载数据
  useEffect(() => {
    fetch(`/api/admin/trips/${slug}`)
      .then(async (r) => {
        if (r.status === 401) {
          setAuthed(false);
        } else if (r.ok) {
          setAuthed(true);
          setTrip(await r.json());
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [slug]);

  async function doLogin() {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (r.ok) {
      setAuthed(true);
      // 重新加载 trip
      const r2 = await fetch(`/api/admin/trips/${slug}`);
      if (r2.ok) setTrip(await r2.json());
    } else {
      setMsg('密码错误');
    }
  }

  async function doSave() {
    if (!trip) return;
    setSaving(true);
    setMsg('');
    const r = await fetch(`/api/admin/trips/${slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trip),
    });
    setSaving(false);
    if (r.ok) setMsg('✅ 已保存');
    else setMsg('❌ ' + (await r.json().catch(() => ({}))).error);
  }

  if (loading) return <div className="p-8 text-[#CEA472]/60">加载中...</div>;

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center p-8">
        <div className="w-full max-w-sm bg-[#1a1a22] border border-[#CEA472]/30 rounded-lg p-8">
          <h1 className="text-xl font-semibold text-[#CEA472] mb-6">Trip Admin — {slug}</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doLogin()}
            placeholder="输入密码"
            className="w-full bg-[#0a0a0f] border border-[#CEA472]/30 text-white px-4 py-2 rounded mb-4"
          />
          {msg && <p className="text-red-400 text-sm mb-4">{msg}</p>}
          <button
            onClick={doLogin}
            className="w-full bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f] font-semibold py-2 rounded"
          >
            登录
          </button>
        </div>
      </div>
    );
  }

  if (!trip) return null;

  const imgUrl = (key: string) => `/api/image/${encodeURIComponent(key)}`;

  function updateCover(v: string) {
    if (!trip) return;
    setTrip({ ...(trip as TripData), cover: v });
  }
  function updateTitle(v: string) {
    if (!trip) return;
    setTrip({ ...(trip as TripData), title: v });
  }
  function updateDestination(v: string) {
    if (!trip) return;
    setTrip({ ...(trip as TripData), destination: v });
  }

  function updateDay(dayIdx: number, patch: Partial<TripDay>) {
    if (!trip) return;
    const days = [...trip.days];
    days[dayIdx] = { ...days[dayIdx], ...patch };
    setTrip({ ...(trip as TripData), days });
  }

  function deleteDayPhoto(dayIdx: number, photoIdx: number) {
    if (!trip) return;
    const days = [...trip.days];
    const photos = [...(days[dayIdx].photos || [])];
    photos.splice(photoIdx, 1);
    days[dayIdx] = { ...days[dayIdx], photos };
    setTrip({ ...(trip as TripData), days });
  }

  function moveDayPhoto(dayIdx: number, photoIdx: number, dir: -1 | 1) {
    if (!trip) return;
    const days = [...trip.days];
    const photos = [...(days[dayIdx].photos || [])];
    const newIdx = photoIdx + dir;
    if (newIdx < 0 || newIdx >= photos.length) return;
    [photos[photoIdx], photos[newIdx]] = [photos[newIdx], photos[photoIdx]];
    days[dayIdx] = { ...days[dayIdx], photos };
    setTrip({ ...(trip as TripData), days });
  }

  function addDayPhoto(dayIdx: number) {
    if (!trip) return;
    const key = prompt('输入图片 storage key (如 trips/guangdong-hk/115.webp):');
    if (!key) return;
    const days = [...trip.days];
    const photos = [...(days[dayIdx].photos || []), key];
    days[dayIdx] = { ...days[dayIdx], photos };
    setTrip({ ...(trip as TripData), days });
  }

  function addDay() {
    if (!trip) return;
    const newIdx = trip.days.length + 1;
    const day: TripDay = {
      index: newIdx,
      title: `Day ${String(newIdx).padStart(2, '0')}`,
      date: trip.days[trip.days.length - 1]?.date || '',
      coords: [114.1, 22.45],
      photos: [],
    };
    setTrip({ ...(trip as TripData), days: [...trip.days, day] });
  }

  function deleteDay(dayIdx: number) {
    if (!trip) return;
    if (!confirm('确认删除这个 Day？')) return;
    const days = trip.days.filter((_, i) => i !== dayIdx).map((d, i) => ({ ...d, index: i + 1 }));
    setTrip({ ...(trip as TripData), days });
  }

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-[#0a0a0f]/90 backdrop-blur border-b border-[#CEA472]/20 px-6 py-4 flex items-center gap-4">
        <Link href="/admin/trips" className="text-white/60 hover:text-white flex items-center gap-1 text-sm">
          <ArrowLeft className="w-4 h-4" /> 全部
        </Link>
        <div className="text-[#CEA472] font-semibold">Trip Admin</div>
        <div className="text-white/40 font-mono text-sm">/ {slug}</div>
        <div className="flex-1" />
        {msg && <div className="text-sm">{msg}</div>}
        <button
          onClick={doSave}
          disabled={saving}
          className="bg-[#CEA472] hover:bg-[#CEA472]/80 disabled:opacity-50 text-[#0a0a0f] font-semibold px-5 py-2 rounded"
        >
          {saving ? '保存中...' : '保存'}
        </button>
      </div>

      <div className="max-w-5xl mx-auto p-6 space-y-8">
        {/* Trip 元数据 */}
        <section className="bg-[#13131a] border border-[#CEA472]/20 rounded-lg p-5">
          <h2 className="text-[#CEA472] font-semibold mb-4">基础信息</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-white/50 text-sm">标题</span>
              <input value={trip.title} onChange={(e) => updateTitle(e.target.value)}
                className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1" />
            </label>
            <label className="block">
              <span className="text-white/50 text-sm">目的地</span>
              <input value={trip.destination || ''} onChange={(e) => updateDestination(e.target.value)}
                className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1" />
            </label>
            <label className="block md:col-span-2">
              <span className="text-white/50 text-sm">Hero 底图 storage key</span>
              <input value={trip.cover || ''} onChange={(e) => updateCover(e.target.value)}
                placeholder="trips/guangdong-hk/001.webp"
                className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1 font-mono text-sm" />
              {trip.cover && (
                <div className="mt-3 w-64">
                  <img src={imgUrl(trip.cover)} alt="" className="w-full rounded border border-[#CEA472]/20" />
                </div>
              )}
            </label>
          </div>
        </section>

        {/* Days */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[#CEA472] font-semibold">Days ({trip.days.length})</h2>
            <button onClick={addDay}
              className="border border-[#CEA472]/40 text-[#CEA472] hover:bg-[#CEA472]/10 px-4 py-1.5 rounded text-sm">
              + 新增 Day
            </button>
          </div>

          {trip.days.map((day, dayIdx) => (
            <div key={dayIdx} className="bg-[#13131a] border border-[#CEA472]/20 rounded-lg p-5">
              <div className="flex items-center gap-3 mb-4">
                <span className="w-7 h-7 rounded-full bg-[#CEA472] text-[#0a0a0f] font-bold text-sm flex items-center justify-center">
                  {day.index}
                </span>
                <input
                  value={day.title}
                  onChange={(e) => updateDay(dayIdx, { title: e.target.value })}
                  className="bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-1.5 text-sm w-40"
                />
                <input
                  type="date"
                  value={day.date}
                  onChange={(e) => updateDay(dayIdx, { date: e.target.value })}
                  className="bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-1.5 text-sm"
                />
                <input
                  value={day.coords.join(', ')}
                  onChange={(e) => {
                    const [lng, lat] = e.target.value.split(',').map(Number);
                    if (!isNaN(lng) && !isNaN(lat)) updateDay(dayIdx, { coords: [lng, lat] });
                  }}
                  placeholder="lng, lat"
                  className="bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-1.5 text-sm w-48 font-mono"
                />
                <div className="flex-1" />
                <button onClick={() => deleteDay(dayIdx)}
                  className="text-red-400 hover:text-red-300 text-sm">
                  删除 Day
                </button>
              </div>

              {/* Day 默认封面（可选）*/}
              <div className="mb-3 flex items-center gap-3">
                <div className="text-white/40 text-xs w-20 shrink-0">Day 封面</div>
                <input
                  value={day.cover || ''}
                  onChange={(e) => updateDay(dayIdx, { cover: e.target.value })}
                  placeholder="留空则用 photos[0] 作默认封面"
                  className="flex-1 bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-1.5 text-xs font-mono"
                />
                {(day.cover || day.photos?.[0]) && (
                  <div className="w-14 h-14 shrink-0 rounded overflow-hidden border border-[#CEA472]/20">
                    <img src={imgUrl(day.cover || day.photos![0])} alt="" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              {/* 照片网格 */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-white/50 text-sm">{day.photos?.length || 0} photos</span>
                <button onClick={() => addDayPhoto(dayIdx)}
                  className="text-[#CEA472] hover:text-[#CEA472]/80 text-sm">+ 添加照片</button>
              </div>

              <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {(day.photos || []).map((photo, photoIdx) => (
                  <div key={photoIdx} className="relative group aspect-square">
                    <img src={imgUrl(photo)} alt="" className="w-full h-full object-cover rounded" />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 rounded">
                      <div className="flex gap-1">
                        <button onClick={() => moveDayPhoto(dayIdx, photoIdx, -1)}
                          className="bg-white/20 hover:bg-white/40 text-white text-xs px-2 py-0.5 rounded">←</button>
                        <button onClick={() => moveDayPhoto(dayIdx, photoIdx, 1)}
                          className="bg-white/20 hover:bg-white/40 text-white text-xs px-2 py-0.5 rounded">→</button>
                      </div>
                      <button onClick={() => deleteDayPhoto(dayIdx, photoIdx)}
                        className="bg-red-600 hover:bg-red-500 text-white text-xs px-2 py-0.5 rounded">删除</button>
                      <span className="text-[10px] text-white/70 font-mono truncate max-w-full px-1">{photo.split('/').pop()}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 批量添加提示 */}
              <div className="mt-3 text-[11px] text-white/40">
                Tip: 批量上传后在此点 "+ 添加照片"，输入 storage key 如 <code className="text-[#CEA472]">trips/guangdong-hk/115.webp</code>
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
