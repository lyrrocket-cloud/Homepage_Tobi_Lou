'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Settings, Plus, MapPin, Calendar, ArrowLeft, Trash2 } from 'lucide-react';

interface TripListItem {
  slug: string;
  title: string;
  destination: string;
  date: string;
  cover: string;
  dayCount: number;
  photoCount: number;
}

export default function AdminTripsPage() {
  const [authed, setAuthed] = useState(false);
  const [password, setPassword] = useState('');
  const [trips, setTrips] = useState<TripListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  // 新建表单
  const [showNew, setShowNew] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDestination, setNewDestination] = useState('');
  const [newDate, setNewDate] = useState('');

  async function load() {
    const r = await fetch('/api/admin/trips');
    if (r.status === 401) { setAuthed(false); setLoading(false); return; }
    if (r.ok) {
      setAuthed(true);
      const d = await r.json();
      setTrips(d.trips);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function doLogin() {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (r.ok) {
      setAuthed(true);
      setMsg('');
      setLoading(true);
      await load();
    } else {
      setMsg('密码错误');
    }
  }

  async function doCreate() {
    const slug = newSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!slug) { setMsg('slug 必填（小写字母+数字+横线）'); return; }
    if (!newTitle.trim()) { setMsg('标题必填'); return; }

    const r = await fetch('/api/admin/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug,
        title: newTitle.trim(),
        destination: newDestination.trim(),
        date: newDate.trim() || new Date().toISOString().slice(0, 7),
      }),
    });

    if (r.ok) {
      setMsg(`✅ Trip "${slug}" 创建成功`);
      setShowNew(false);
      setNewSlug(''); setNewTitle(''); setNewDestination(''); setNewDate('');
      await load();
    } else {
      setMsg('❌ ' + (await r.json().catch(() => ({ error: '未知错误' }))).error);
    }
  }

  if (loading) return <div className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center">加载中...</div>;

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center p-8">
        <div className="w-full max-w-sm bg-[#1a1a22] border border-[#CEA472]/30 rounded-lg p-8">
          <h1 className="text-xl font-semibold text-[#CEA472] mb-6 flex items-center gap-2">
            <Settings className="w-5 h-5" /> Trip Admin
          </h1>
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
          <Link href="/" className="block text-center text-white/50 hover:text-white text-sm mt-4">← 返回首页</Link>
        </div>
      </div>
    );
  }

  const imgUrl = (k: string) => k ? `/api/image/${encodeURIComponent(k)}` : '';

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-[#0a0a0f]/90 backdrop-blur border-b border-[#CEA472]/20 px-6 py-4 flex items-center gap-4">
        <Link href="/" className="text-white/60 hover:text-white flex items-center gap-1 text-sm">
          <ArrowLeft className="w-4 h-4" /> 首页
        </Link>
        <div className="text-[#CEA472] font-semibold text-lg">Trip Admin</div>
        <div className="text-white/40 text-sm">管理 {trips.length} 个 Trip</div>
        <div className="flex-1" />
        <button
          onClick={() => setShowNew(true)}
          className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f] font-semibold px-4 py-2 rounded flex items-center gap-1.5 text-sm"
        >
          <Plus className="w-4 h-4" /> 新建 Trip
        </button>
      </div>

      <div className="max-w-5xl mx-auto p-6">
        {msg && (
          <div className={`mb-4 p-3 rounded text-sm ${msg.startsWith('✅') ? 'bg-green-900/30 border border-green-500/30' : msg.startsWith('❌') ? 'bg-red-900/30 border border-red-500/30' : 'bg-[#1a1a22] border border-[#CEA472]/20'}`}>
            {msg}
          </div>
        )}

        {/* 新建 Trip 表单 */}
        {showNew && (
          <div className="mb-6 bg-[#13131a] border border-[#CEA472]/30 rounded-lg p-5">
            <h3 className="text-[#CEA472] font-semibold mb-4">新建 Trip</h3>
            <div className="grid md:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-white/50 text-sm">slug（URL 用）</span>
                <input
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="guangdong-hk"
                  className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1 font-mono text-sm"
                />
              </label>
              <label className="block">
                <span className="text-white/50 text-sm">标题</span>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="广东香港 · 五日漫游"
                  className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1"
                />
              </label>
              <label className="block">
                <span className="text-white/50 text-sm">目的地</span>
                <input
                  value={newDestination}
                  onChange={(e) => setNewDestination(e.target.value)}
                  placeholder="Shenzhen · Hong Kong"
                  className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1"
                />
              </label>
              <label className="block">
                <span className="text-white/50 text-sm">日期（YYYY-MM 或 YYYY-MM-DD）</span>
                <input
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  placeholder="2026-10"
                  className="w-full bg-[#0a0a0f] border border-[#CEA472]/20 rounded px-3 py-2 mt-1 font-mono text-sm"
                />
              </label>
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={doCreate}
                className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f] font-semibold px-5 py-2 rounded text-sm"
              >
                创建
              </button>
              <button
                onClick={() => { setShowNew(false); setMsg(''); }}
                className="border border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 px-5 py-2 rounded text-sm"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* Trip 列表 */}
        <div className="space-y-3">
          {trips.length === 0 && !showNew && (
            <div className="text-center py-16 text-white/40">
              还没有 Trip。点击右上角「新建 Trip」开始。
            </div>
          )}

          {trips.map((t) => (
            <Link
              key={t.slug}
              href={`/admin/trips/${t.slug}`}
              className="photo-card group border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden flex flex-col sm:flex-row"
            >
              <div className="relative w-full h-36 sm:w-56 sm:h-auto shrink-0 overflow-hidden bg-black/40">
                {t.cover ? (
                  <img
                    src={imgUrl(t.cover)}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-white/30 font-mono text-sm">no cover</div>
                )}
              </div>
              <div className="flex-1 p-4 md:p-5 bg-gradient-to-r from-black/60 to-black/40 flex flex-col justify-center">
                <div className="text-[#CEA472]/50 text-[10px] font-mono mb-1">{t.slug}</div>
                <h3 className="text-lg md:text-xl font-bold text-white group-hover:text-[#CEA472] transition-colors line-clamp-1">
                  {t.title}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
                  {t.destination && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#CEA472]" />
                      {t.destination}
                    </span>
                  )}
                  {t.date && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#CEA472]" />
                      {t.date}
                    </span>
                  )}
                  <span className="text-white/40">
                    {t.dayCount} days · {t.photoCount} photos
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
