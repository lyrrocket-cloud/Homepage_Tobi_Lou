'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Calendar, ChevronLeft, MapPin, Menu, Play, Video } from 'lucide-react';
import { CollectionSubnav } from '@/components/collection-subnav';
import { CardContent } from '@/components/ui/card';
import { sizedImageUrl } from '@/lib/image-url';
import { CONTENT_SHELL_CLASS } from '@/lib/layout-widths';

// 视频条目：由各行程 data/trips/<slug>/videos.json 汇总后经服务端下发
export interface VideoItemPayload {
  key: string;
  slug: string;
  tripTitle: string;
  title: string;
  // B 站封面（可能缺失）
  cover: string;
  // 行程封面：视频封面取不到时兜底
  tripCover: string;
  // 行程起始月份 YYYY-MM，与照片页的 date 同格式
  date: string;
  year: number;
  // 行程分类 ID，可逗号分隔
  category: string;
}

// 分类口径与影像集（/photos）共用同一套 ID
const CATEGORIES = [
  { id: 'friend', name: '朋友' },
  { id: 'family', name: '家庭' },
  { id: 'work', name: '工作' },
  { id: 'personal', name: '个人' },
];

// 与照片页一致：卡片日期只显示到月份
function formatMonth(date: string): string {
  const [year, month] = date.split('-');
  if (!year) return '';
  if (!month) return `${year}年`;
  return `${year}年${month}月`;
}

// 封面：B 站封面优先，取不到（缺字段 / 防盗链失败）时回退行程封面
function VideoCover({ cover, fallback, alt }: { cover: string; fallback: string; alt: string }) {
  const [src, setSrc] = useState(cover || fallback);
  if (!src) return null;

  return (
    <Image
      src={sizedImageUrl(src, 400)}
      alt={alt}
      fill
      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
      referrerPolicy="no-referrer"
      onError={() => {
        if (fallback && src !== fallback) setSrc(fallback);
      }}
      className="object-cover group-hover:scale-110 transition-transform duration-700"
    />
  );
}

export function VideoCollection({ items }: { items: VideoItemPayload[] }) {
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [isTimelineVisible, setIsTimelineVisible] = useState(false);

  // 年份归档只列出确实有视频的年份，不硬凑空年份
  const years = Array.from(
    new Set(items.map(item => item.year).filter(year => year > 0)),
  ).sort((a, b) => b - a);
  const yearCount = (year: number) => items.filter(item => item.year === year).length;

  const filteredItems = items.filter(item => {
    if (selectedYear !== 'all' && item.year !== selectedYear) return false;
    if (selectedCategories.length === 0) return true;
    const itemCategories = (item.category || '').split(',').filter(Boolean);
    return selectedCategories.some(category => itemCategories.includes(category));
  });

  const clearAllFilters = () => {
    setSelectedYear('all');
    setSelectedCategories([]);
  };

  const toggleCategoryFilter = (categoryId: string) => {
    setSelectedCategories(prev =>
      prev.includes(categoryId) ? prev.filter(c => c !== categoryId) : [...prev, categoryId],
    );
  };

  return (
    <div className="min-h-screen bg-transparent relative overflow-x-clip">
      <div className="relative z-10 pt-14">
        {/* 旅行集二级入口：内容第一行，与时间轴 / 网格同一条内容边界 */}
        <div className={`${CONTENT_SHELL_CLASS}`}>
          <CollectionSubnav current="videos" />
          <div className="flex relative">
            {/* 左侧时间轴：与照片页同一套形态，只保留有视频的年份 */}
            <aside
              className={`min-h-[calc(100vh-65px)] sticky top-[65px] self-start transition-all duration-300 overflow-hidden animate-section-in ${
                isTimelineVisible ? 'w-48' : 'w-0 lg:w-48'
              }`}
              style={{ animationDelay: '120ms' }}
            >
              <div
                className={`relative h-full py-6 w-48 ${
                  isTimelineVisible ? 'opacity-100' : 'opacity-0 lg:opacity-100'
                } transition-opacity duration-300`}
              >
                {isTimelineVisible && (
                  <button
                    onClick={() => setIsTimelineVisible(false)}
                    className="lg:hidden absolute right-2 top-0 z-10 p-1 text-gray-400 hover:text-[#CEA472] transition-colors"
                    title="隐藏时间轴"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}

                <div className="relative h-full flex flex-col">
                  <div className="flex-1 overflow-y-auto px-2 py-8" style={{ scrollbarWidth: 'none' }}>
                    <div className="absolute left-6 top-8 bottom-8 w-0.5 bg-[#CEA472]/20" />

                    {/* 全部按钮 */}
                    <div className="relative pl-10 mb-3">
                      <button
                        onClick={clearAllFilters}
                        className={`flex items-center gap-2 transition-all text-sm ${
                          selectedYear === 'all' && selectedCategories.length === 0
                            ? 'text-[#CEA472] font-medium'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        <span
                          className={`absolute left-3 w-2.5 h-2.5 rounded-full transition-all ${
                            selectedYear === 'all' && selectedCategories.length === 0
                              ? 'bg-[#CEA472]'
                              : 'bg-[#CEA472]/30'
                          }`}
                        />
                        <span>全部</span>
                      </button>
                    </div>

                    {/* 年份列表 */}
                    <div className="space-y-1 mb-2">
                      {years.map((year, i) => {
                        const count = yearCount(year);
                        const isActive = selectedYear === year;

                        return (
                          <div
                            key={year}
                            className="relative pl-10 group/item timeline-item"
                            style={{ animationDelay: `${160 + i * 40}ms` }}
                          >
                            <span
                              className={`absolute left-3 w-2.5 h-2.5 rounded-full transition-all ${
                                isActive
                                  ? 'bg-[#CEA472] scale-110'
                                  : 'bg-[#CEA472]/30 group-hover/item:bg-[#CEA472] group-hover/item:scale-110'
                              }`}
                            />
                            <button
                              onClick={() => setSelectedYear(year)}
                              className={`flex items-center justify-between w-full py-0.5 transition-all text-sm ${
                                isActive
                                  ? 'text-[#CEA472] font-medium'
                                  : 'text-gray-400 hover:text-white'
                              }`}
                            >
                              <span>{year}</span>
                              <span className={`text-xs ${isActive ? 'text-[#CEA472]' : 'text-gray-500'}`}>
                                {count}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </aside>

            {/* 右侧内容区 */}
            <main className="min-w-0 flex-1 p-6">
              {/* 移动端首屏不占位的大标题（桌面隐藏），保证无障碍语义 */}
              <h2 className="sr-only md:hidden">全部视频</h2>

              {/* 分类筛选栏：左侧横滚分类 + 右侧移动端工具组 */}
              <div className="mb-6 flex items-center gap-3 animate-section-in" style={{ animationDelay: '200ms' }}>
                <div className="flex min-w-0 flex-1 items-center gap-3 flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
                  <span className="shrink-0 whitespace-nowrap text-sm text-gray-400">分类：</span>
                  <button
                    onClick={() => setSelectedCategories([])}
                    className={`shrink-0 whitespace-nowrap animate-chip-in px-2 py-1.5 text-sm font-medium transition-colors ${
                      selectedCategories.length === 0
                        ? 'text-[#CEA472]'
                        : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
                    }`}
                    style={{ animationDelay: '220ms' }}
                  >
                    全部
                  </button>
                  <span className="shrink-0 whitespace-nowrap text-[#CEA472]/30">|</span>
                  {CATEGORIES.map((cat, i) => {
                    const isActive = selectedCategories.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        onClick={() => toggleCategoryFilter(cat.id)}
                        className={`shrink-0 whitespace-nowrap animate-chip-in px-2 py-1.5 text-sm font-medium transition-colors ${
                          isActive ? 'text-[#CEA472]' : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
                        }`}
                        style={{ animationDelay: `${280 + i * 60}ms` }}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>

                {/* 移动端工具组：时间轴，固定不参与横滚 */}
                <div className="flex shrink-0 items-center gap-1.5 md:hidden">
                  <button
                    onClick={() => setIsTimelineVisible(true)}
                    title="显示时间轴"
                    className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/55 transition-colors hover:text-[#CEA472]"
                  >
                    <Menu className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 标题行（移动端整块隐藏，桌面与照片页同一条基线） */}
              <div className="mb-6 hidden items-center justify-between md:flex animate-section-in" style={{ animationDelay: '300ms' }}>
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  {selectedYear === 'all' ? '全部视频' : `${selectedYear}年`}
                  {selectedCategories.length > 0 && (
                    <span className="text-[#CEA472]">
                      · {selectedCategories.map(c => CATEGORIES.find(cat => cat.id === c)?.name).join('、')}
                    </span>
                  )}
                </h2>
                {/* 与照片页右侧管理按钮同高，保证标题行与网格起点和照片页对齐 */}
                <span className="flex h-9 items-center text-sm text-white/45">
                  {filteredItems.length} 个视频
                </span>
              </div>

              {/* 视频网格 */}
              {filteredItems.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center h-64 text-gray-500 animate-section-in"
                  style={{ animationDelay: '400ms' }}
                >
                  <Video className="w-12 h-12 mb-4 opacity-50" />
                  <p>暂无视频</p>
                  <p className="text-sm mt-1">视频会随行程自动汇总到这里</p>
                </div>
              ) : (
                <div
                  className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 photo-grid-fade"
                  key={`${selectedYear}-${selectedCategories.join(',')}`}
                >
                  {filteredItems.map((item, idx) => (
                    <Link
                      key={item.key}
                      href={`/trips/${item.slug}?view=videos`}
                      aria-label={`进入【${item.tripTitle}】的视频`}
                      className="photo-card group flex flex-col border-0 rounded-none shadow-sm bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CEA472]"
                      style={{ ['--pc-delay' as string]: `${idx * 40}ms` }}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden">
                        <VideoCover cover={item.cover} fallback={item.tripCover} alt={item.title} />

                        <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/60 px-2 py-0.5 text-xs text-[#CEA472] backdrop-blur-sm">
                          <Play className="w-3 h-3" />
                          <span>视频</span>
                        </div>

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                      </div>

                      <CardContent className="p-4 bg-gradient-to-r from-black/60 to-black/40">
                        <h3 className="line-clamp-2 text-[13px] font-medium leading-snug text-white">
                          {item.title}
                        </h3>
                        <div className="mt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <div className="flex items-center gap-2 text-sm text-white/80">
                            <MapPin className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span className="line-clamp-1">{item.tripTitle || '未知行程'}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-white/60">
                            <Calendar className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span>{formatMonth(item.date)}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Link>
                  ))}
                </div>
              )}
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
