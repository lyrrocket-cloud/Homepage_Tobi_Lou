'use client';

import { useState, useRef, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { beginPhotoTransition } from '@/lib/photo-transition';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, MapPin, Calendar, ChevronRight, Camera, Upload, Loader2, Check, Lock, Settings, Trash2, Edit, ChevronLeft, Menu } from 'lucide-react';
import { UnifiedPhotoManager } from '@/components/unified-photo-manager';
import { CollectionSubnav } from '@/components/collection-subnav';
import { sizedImageUrl } from '@/lib/image-url';
import { tripImageUrl } from '@/lib/trip-settings';
import type { TripAlbumSummary } from '@/app/api/trips/albums/route';
import { CONTENT_MAX_WIDTH_CLASS, CONTENT_SHELL_CLASS } from '@/lib/layout-widths';
import React from 'react';

// 照片类型定义
interface Photo {
  id: number;
  title: string;
  region_id: number;
  date: string;
  year: number;
  image_key: string;
  image_url: string;
  url?: string;
  category: string;
  is_yearly?: boolean;
  created_at: string;
  region?: {
    id: number;
    name: string;
    type: string;
  };
}

// 地区类型定义
interface Region {
  id: number;
  name: string;
  type: string;
  parentId: number | null;
  children?: Region[];
}

// 生成年份数组 (2026-2011)
const years = Array.from({ length: 16 }, (_, i) => 2026 - i);

// 特殊年份选项
const specialYears = [
  { id: '2001-2010', label: '2001-2010', startYear: 2001, endYear: 2010 },
  { id: '1991-2000', label: '1991-2000', startYear: 1991, endYear: 2000 },
  { id: '-1990', label: '1990及以前', startYear: 0, endYear: 1990 },
];

// 分类列表
const categories = [
  { id: 'friend', name: '朋友' },
  { id: 'family', name: '家庭' },
  { id: 'work', name: '工作' },
  { id: 'personal', name: '个人' },
];

// 加载中组件
function PhotoGalleryLoading() {
  return (
    <div className="min-h-screen bg-[#0a0a0f] relative overflow-hidden">
      <div className="fixed inset-0 z-0">
        <Image
          src="/assets/background.webp"
          alt="背景"
          fill
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/80 to-black/90" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-black/60" />
      </div>
      <div className={`relative z-10 ${CONTENT_MAX_WIDTH_CLASS} mx-auto px-6 pt-28`}>
        <div className="photo-grid-skeleton">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="photo-skeleton-card">
              <div className="skel-image" />
              <div className="skel-meta">
                <div className="skel-line short" />
                <div className="skel-line xshort" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// 主画廊组件（使用 useSearchParams）
function PhotoGalleryContent() {
  // 从 URL 读取分类参数
  const searchParams = useSearchParams();
  const categoryParam = searchParams.get('category');
  const router = useRouter();
  
  // 照片数据
  const [photos, setPhotos] = useState<Photo[]>([]);
  // 行程相册：由旅行集（src/content/trips + data/trips）自动派生
  const [tripAlbums, setTripAlbums] = useState<TripAlbumSummary[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedYear, setSelectedYear] = useState<number | 'all' | string>('all');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => {
    // 如果 URL 中有有效的分类参数，则初始化为该分类
    if (categoryParam && categories.some(c => c.id === categoryParam)) {
      return [categoryParam];
    }
    return [];
  });
  const [isTimelineVisible, setIsTimelineVisible] = useState(false);
  const [isManageOpen, setIsManageOpen] = useState(false);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [isAddPhotoOpen, setIsAddPhotoOpen] = useState(false);
  const [isEditPhotoOpen, setIsEditPhotoOpen] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState<Photo | null>(null);
  const [password, setPassword] = useState('');
  const [activePassword, setActivePassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newPhoto, setNewPhoto] = useState<{
    title: string;
    regionId: number | null;
    yearMonth: string;
    image: string;
    imageKey: string;
    url: string;
    categories: string[];
  }>({
    title: '',
    regionId: null,
    yearMonth: '',
    image: '',
    imageKey: '',
    url: '',
    categories: [],
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  // 加载地区数据（只加载中国省份一级）
  const loadRegions = async () => {
    try {
      const response = await fetch('/api/regions?type=china');
      const data = await response.json();
      if (data.success && data.data) {
        // 只保留省一级（parent_id 为 null）
        const provinces = data.data.filter((r: Region) => !r.parentId);
        setRegions(provinces);
      }
    } catch (error) {
      console.error('加载地区失败:', error);
    }
  };

  // 从数据库加载照片
  const loadPhotos = async () => {
    try {
      const response = await fetch('/api/gallery/photos');
      const data = await response.json();
      if (data.photos) {
        setPhotos(data.photos);
      }
    } catch (error) {
      console.error('加载照片失败:', error);
    }
  };

  // 加载由旅行集自动生成的行程相册
  const loadTripAlbums = async () => {
    try {
      const response = await fetch('/api/trips/albums');
      const data = await response.json();
      if (data.success && Array.isArray(data.albums)) {
        setTripAlbums(data.albums);
      }
    } catch (error) {
      console.error('加载行程相册失败:', error);
    }
  };

  // 初始化加载（地区列表仅在旧版添加弹窗使用，改由 UnifiedPhotoManager 打开时自行加载）
  useEffect(() => {
    Promise.all([loadPhotos(), loadTripAlbums()]).finally(() => setIsLoading(false));
  }, []);

  // 清空所有筛选
  const clearAllFilters = () => {
    setSelectedYear('all');
    setSelectedCategories([]);
  };

  // 切换分类筛选
  const toggleCategoryFilter = (categoryId: string) => {
    setSelectedCategories(prev => {
      if (prev.includes(categoryId)) {
        return prev.filter(c => c !== categoryId);
      } else {
        return [...prev, categoryId];
      }
    });
  };

  // 切换照片分类标签
  const togglePhotoCategory = (categoryId: string) => {
    setNewPhoto(prev => ({
      ...prev,
      categories: prev.categories?.includes(categoryId)
        ? prev.categories.filter(c => c !== categoryId)
        : [...(prev.categories || []), categoryId]
    }));
  };

  // 切换编辑照片的分类标签
  const toggleEditPhotoCategory = (categoryId: string) => {
    if (!editingPhoto) return;
    const currentCategories = editingPhoto.category ? editingPhoto.category.split(',') : [];
    const newCategories = currentCategories.includes(categoryId)
      ? currentCategories.filter(c => c !== categoryId)
      : [...currentCategories, categoryId];
    setEditingPhoto({ ...editingPhoto, category: newCategories.join(',') });
  };

  // 验证密码 —— 前端只做会话入口，真实鉴权完全在后端完成
  const handlePasswordSubmit = () => {
    if (!password || password.length < 3) {
      setPasswordError(true);
      return;
    }
    setActivePassword(password);
    setPassword('');
    setIsPasswordOpen(false);
    setIsManageOpen(true);
  };

  // 打开管理面板
  const handleOpenManage = () => {
    setActivePassword('');
    setPassword('');
    setPasswordError(false);
    setIsPasswordOpen(true);
  };

  // 打开编辑弹窗
  const handleOpenEdit = (photo: Photo) => {
    setEditingPhoto({
      ...photo,
      image_url: photo.image_url,
    });
    setIsEditPhotoOpen(true);
  };

  // 编辑照片图片上传
  const handleEditImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/gallery/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (data.success) {
        setEditingPhoto(prev => prev ? ({
          ...prev,
          image_url: data.url,
          image_key: data.key,
        }) : null);
      } else {
        alert('上传失败: ' + data.error);
      }
    } catch (error) {
      console.error('上传错误:', error);
      alert('上传失败，请重试');
    } finally {
      setIsUploading(false);
    }
  };

  // 更新照片
  const handleUpdatePhoto = async () => {
    if (!editingPhoto) return;

    setIsSaving(true);

    try {
      const response = await fetch('/api/gallery/photos', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingPhoto.id,
          title: editingPhoto.title,
          regionId: editingPhoto.region_id,
          date: editingPhoto.date,
          year: parseInt(editingPhoto.date.split('-')[0]),
          imageKey: editingPhoto.image_key,
          imageUrl: editingPhoto.image_url,
          url: editingPhoto.url || null,
          category: editingPhoto.category,
        }),
      });

      if (response.ok) {
        await loadPhotos();
        setIsEditPhotoOpen(false);
        setEditingPhoto(null);
      } else {
        alert('更新失败');
      }
    } catch (error) {
      console.error('更新照片失败:', error);
      alert('更新照片失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  // 按年份和分类筛选照片
  const filteredPhotos = photos.filter(photo => {
    let matchYear = true;
    
    if (selectedYear === 'all') {
      matchYear = true;
    } else if (typeof selectedYear === 'number') {
      matchYear = photo.year === selectedYear;
    } else {
      const special = specialYears.find(s => s.id === selectedYear);
      if (special) {
        if (special.id === '-1989') {
          matchYear = (photo.year || 0) <= 1989;
        } else {
          matchYear = (photo.year || 0) >= special.startYear && (photo.year || 0) <= special.endYear;
        }
      }
    }
    
    const matchCategory = selectedCategories.length === 0 ? true : 
      selectedCategories.some(cat => (photo.category || '').split(',').includes(cat));
    return matchYear && matchCategory;
  }).sort((a, b) => {
    // 排序逻辑：同年内，月份照片按日期降序，年度相册排在最后
    // 1. 先按年份降序
    if (b.year !== a.year) {
      return b.year - a.year;
    }
    // 2. 同年内，年度相册排在最后
    if (a.is_yearly && !b.is_yearly) return 1;
    if (!a.is_yearly && b.is_yearly) return -1;
    // 3. 都是月份照片或都是年度相册，按日期降序
    return b.date.localeCompare(a.date);
  });

  // 行程相册按行程日期归入年份，并按行程分类参与筛选；无分类行程仅在「全部」展示
  const filteredAlbums = tripAlbums.filter(album => {
    if (selectedYear !== 'all') {
      if (typeof selectedYear === 'number') {
        if (album.year !== selectedYear) return false;
      } else {
        const special = specialYears.find(s => s.id === selectedYear);
        if (special && (album.year < special.startYear || album.year > special.endYear)) {
          return false;
        }
      }
    }

    if (selectedCategories.length === 0) return true;
    const albumCategories = (album.category || '').split(',').filter(Boolean);
    return selectedCategories.some(category => albumCategories.includes(category));
  });

  // 与手动照片完全相同的排序规则：年份降序 → 同年内年度相册最后 → 日期降序
  // 行程相册映射为起始月份（YYYY-MM）的普通月度条目，和照片一起参与排序
  const gridItems = [
    ...filteredPhotos.map(photo => ({
      kind: 'photo' as const,
      year: photo.year || 0,
      isYearly: !!photo.is_yearly,
      date: photo.date,
      photo,
    })),
    ...filteredAlbums.map(album => ({
      kind: 'album' as const,
      year: album.year,
      isYearly: false,
      date: album.date,
      album,
    })),
  ].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    if (a.isYearly && !b.isYearly) return 1;
    if (!a.isYearly && b.isYearly) return -1;
    return b.date.localeCompare(a.date);
  });

  // 获取指定年份的条目数量（照片 + 行程相册）
  const getYearCount = (year: number) => {
    return photos.filter(photo => photo.year === year).length
      + tripAlbums.filter(album => album.year === year).length;
  };

  // 获取特殊年份范围的条目数量（照片 + 行程相册）
  const getSpecialYearCount = (specialId: string) => {
    const special = specialYears.find(s => s.id === specialId);
    if (!special) return 0;

    const photoCount = photos.filter(photo => {
      if (special.id === '-1989') {
        return (photo.year || 0) <= 1989;
      }
      return (photo.year || 0) >= special.startYear && (photo.year || 0) <= special.endYear;
    }).length;
    const albumCount = tripAlbums.filter(
      album => album.year >= special.startYear && album.year <= special.endYear,
    ).length;

    return photoCount + albumCount;
  };

  // 处理图片上传
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/gallery/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (data.success) {
        setNewPhoto(prev => ({
          ...prev,
          image: data.url,
          imageKey: data.key,
        }));
      } else {
        alert('上传失败: ' + data.error);
      }
    } catch (error) {
      console.error('上传错误:', error);
      alert('上传失败，请重试');
    } finally {
      setIsUploading(false);
    }
  };

  // 添加照片到数据库
  const handleAddPhoto = async () => {
    if (!newPhoto.title || !newPhoto.regionId || !newPhoto.yearMonth || !newPhoto.image || newPhoto.categories?.length === 0) return;

    setIsSaving(true);

    try {
      const year = parseInt(newPhoto.yearMonth.split('-')[0]);
      const categoryString = newPhoto.categories.join(',');
      
      await fetch('/api/gallery/photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newPhoto.title,
          regionId: newPhoto.regionId,
          date: newPhoto.yearMonth,
          year: year,
          imageKey: newPhoto.imageKey,
          imageUrl: newPhoto.image,
          url: newPhoto.url || null,
          category: categoryString,
        }),
      });

      await loadPhotos();
      
      setNewPhoto({
        title: '',
        regionId: null,
        yearMonth: '',
        image: '',
        imageKey: '',
        url: '',
        categories: [],
      });
      setIsAddPhotoOpen(false);
    } catch (error) {
      console.error('添加照片失败:', error);
      alert('添加照片失败，请重试');
    } finally {
      setIsSaving(false);
    }
  };

  // 删除照片
  const handleDeletePhoto = async (id: number) => {
    if (!confirm('确定要删除这张照片吗？')) return;

    try {
      const response = await fetch(`/api/gallery/photos?id=${id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        await loadPhotos();
      } else {
        alert('删除失败');
      }
    } catch (error) {
      console.error('删除照片失败:', error);
      alert('删除照片失败');
    }
  };

  // 格式化日期显示
  const formatDate = (dateStr: string, isYearly?: boolean) => {
    const [year, month] = dateStr.split('-');
    // 特殊年份存储格式
    if (year === '2001A') return '2001-2010年';
    if (year === '1991B') return '1991-2000年';
    if (year === '1990C') return '1990及以前';
    // 年度相册或月份为00时只显示年份
    if (isYearly || month === '00') {
      return `${year}年`;
    }
    return `${year}年${month}月`;
  };

  // 获取地区名称
  const getRegionName = (photo: Photo) => {
    return photo.region?.name || '未知地点';
  };

  // 渲染地区选择器选项（只显示省份）
  const renderRegionOptions = (regionList: Region[]): React.ReactNode[] => {
    return regionList.map(region => (
      <option key={region.id} value={region.id}>
        {region.name}
      </option>
    ));
  };

  return (
    <div className="min-h-screen bg-transparent relative overflow-x-clip">
      {/* 主内容区 */}
      <div className="relative z-10 pt-14">
        {/* 旅行集二级入口：内容第一行，与时间轴 / 网格同一条内容边界 */}
        <div className={`${CONTENT_SHELL_CLASS}`}>
          <CollectionSubnav current="photos" />
          <div className="flex relative">
          {/* 左侧时间轴 */}
          <aside className={`min-h-[calc(100vh-65px)] sticky top-[65px] self-start transition-all duration-300 overflow-hidden animate-section-in ${
            isTimelineVisible ? 'w-48' : 'w-0 lg:w-48'
          }`} style={{ animationDelay: '120ms' }}>
            <div className={`relative h-full py-6 w-48 ${isTimelineVisible ? 'opacity-100' : 'opacity-0 lg:opacity-100'} transition-opacity duration-300`}>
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
                      <span className={`absolute left-3 w-2.5 h-2.5 rounded-full transition-all ${
                        selectedYear === 'all' && selectedCategories.length === 0
                          ? 'bg-[#CEA472]'
                          : 'bg-[#CEA472]/30'
                      }`} />
                      <span>全部</span>
                    </button>
                  </div>

                  {/* 年份列表 */}
                  <div className="space-y-1 mb-2">
                    {years.map((year, i) => {
                      const count = getYearCount(year);
                      const isActive = selectedYear === year;
                      const hasPhotos = count > 0;
                      
                      return (
                        <div key={year} className="relative pl-10 group/item timeline-item" style={{ animationDelay: `${160 + i * 40}ms` }}>
                          <span className={`absolute left-3 w-2.5 h-2.5 rounded-full transition-all ${
                            isActive ? 'bg-[#CEA472] scale-110'
                              : hasPhotos ? 'bg-[#CEA472]/30 group-hover/item:bg-[#CEA472] group-hover/item:scale-110'
                              : 'bg-white/15'
                          }`} />
                          <button
                            onClick={() => hasPhotos && setSelectedYear(year)}
                            disabled={!hasPhotos}
                            className={`flex items-center justify-between w-full py-0.5 transition-all text-sm ${
                              isActive ? 'text-[#CEA472] font-medium'
                                : hasPhotos ? 'text-gray-400 hover:text-white'
                                : 'text-gray-700 cursor-not-allowed'
                            }`}
                          >
                            <span>{year}</span>
                            {hasPhotos && <span className={`text-xs ${isActive ? 'text-[#CEA472]' : 'text-gray-500'}`}>{count}</span>}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* 特殊年份 */}
                  {specialYears.map((special, i) => {
                    const count = getSpecialYearCount(special.id);
                    const isActive = selectedYear === special.id;
                    const hasPhotos = count > 0;
                    
                    return (
                      <div key={special.id} className="relative pl-10 timeline-item" style={{ animationDelay: `${160 + (years.length + i) * 40}ms` }}>
                        <span className={`absolute left-3 w-2.5 h-2.5 rounded-full transition-all ${
                          isActive ? 'bg-[#CEA472] scale-110'
                            : hasPhotos ? 'bg-[#CEA472]/30'
                            : 'bg-white/15'
                        }`} />
                        <button
                          onClick={() => hasPhotos && setSelectedYear(special.id)}
                          disabled={!hasPhotos}
                          className={`flex items-center justify-between w-full py-0.5 transition-all text-sm ${
                            isActive ? 'text-[#CEA472] font-medium'
                              : hasPhotos ? 'text-gray-500 hover:text-gray-300'
                              : 'text-gray-700 cursor-not-allowed'
                          }`}
                        >
                          <span>{special.label}</span>
                          {hasPhotos && <span className="text-xs text-gray-500">{count}</span>}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>

          {/* 右侧内容区 */}
          <main className="min-w-0 flex-1 p-6">
            {/* 移动端首屏不占位的大标题（桌面隐藏），保证无障碍语义 */}
            <h2 className="sr-only md:hidden">全部照片</h2>

            {/* 分类筛选栏：左侧横滚分类 + 右侧移动端工具组 */}
            <div className="mb-6 flex items-center gap-3 animate-section-in" style={{ animationDelay: '200ms' }}>
              <div className="flex min-w-0 flex-1 items-center gap-1.5 flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:gap-3 md:overflow-visible">
                <span className="hidden shrink-0 whitespace-nowrap text-sm text-gray-400 md:inline">分类：</span>
                <button
                  onClick={() => setSelectedCategories([])}
                  className={`shrink-0 whitespace-nowrap animate-chip-in px-1 py-1.5 text-xs font-medium transition-colors md:px-2 md:text-sm ${
                    selectedCategories.length === 0
                      ? 'text-[#CEA472]'
                      : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
                  }`}
                  style={{ animationDelay: '220ms' }}
                >
                  全部
                </button>
                <span className="shrink-0 whitespace-nowrap text-[#CEA472]/30">|</span>
                {categories.map((cat, i) => {
                  const isActive = selectedCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      onClick={() => toggleCategoryFilter(cat.id)}
                      className={`shrink-0 whitespace-nowrap animate-chip-in px-1 py-1.5 text-xs font-medium transition-colors md:px-2 md:text-sm ${
                        isActive ? 'text-[#CEA472]'
                          : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
                      }`}
                      style={{ animationDelay: `${280 + i * 60}ms` }}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>

              {/* 移动端工具组：时间轴 + 相册设置，固定不参与横滚 */}
              <div className="flex shrink-0 items-center gap-1.5 md:hidden">
                <button
                  onClick={() => setIsTimelineVisible(true)}
                  title="显示时间轴"
                  className="flex h-8 w-8 items-center justify-center text-white/55 transition-colors hover:text-[#CEA472]"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <UnifiedPhotoManager
                  onPhotoAdded={loadPhotos}
                  renderTrigger={(open) => (
                    <button
                      onClick={open}
                      title="相册设置"
                      className="flex h-8 w-8 items-center justify-center text-white/55 transition-colors hover:text-[#CEA472]"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  )}
                />
              </div>
            </div>

            {/* 标题 + 管理按钮（移动端整块隐藏，桌面保持原样） */}
            <div className="mb-6 hidden items-center justify-between md:flex animate-section-in" style={{ animationDelay: '300ms' }}>
              <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                {selectedYear === 'all' ? '全部照片' : 
                  typeof selectedYear === 'number' ? `${selectedYear}年` :
                  specialYears.find(s => s.id === selectedYear)?.label || '照片汇总'
                }
                {selectedCategories.length > 0 && (
                  <span className="text-[#CEA472]">
                    · {selectedCategories.map(c => categories.find(cat => cat.id === c)?.name).join('、')}
                  </span>
                )}
              </h2>
              <UnifiedPhotoManager onPhotoAdded={loadPhotos} />
            </div>

            {/* 照片网格 */}
            {isLoading ? (
              <div className="photo-grid-skeleton animate-section-in" style={{ animationDelay: '400ms' }}>
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="photo-skeleton-card">
                    <div className="skel-image" />
                    <div className="skel-meta">
                      <div className="skel-line short" />
                      <div className="skel-line xshort" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredPhotos.length === 0 && filteredAlbums.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-white/55 animate-section-in" style={{ animationDelay: '400ms' }}>
                <Camera className="w-12 h-12 mb-4 opacity-50" />
                <p className="[text-shadow:0_1px_10px_rgba(0,0,0,0.85)]">暂无照片</p>
                <p className="text-sm mt-1">点击右上角&quot;管理&quot;添加照片</p>
              </div>
            ) : (
              <div 
                className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 photo-grid-fade"
                key={`${selectedYear}-${selectedCategories.join(',')}`}
              >
                {/* 行程相册由旅行集自动生成；点击进入该行程的照片视图 */}
                {gridItems.map((item, idx) =>
                  item.kind === 'album' ? (
                    <Link
                      key={`trip-${item.album.slug}`}
                      href={`/trips/${item.album.slug}?view=photos`}
                      data-trip-album={item.album.slug}
                      aria-label={`进入【${item.album.title}】的照片`}
                      className="photo-card group flex flex-col gap-6 py-6 border-0 rounded-none shadow-sm bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CEA472]"
                      style={{ ['--pc-delay' as string]: `${idx * 40}ms` }}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden">
                        <Image
                          src={sizedImageUrl(tripImageUrl(item.album.cover), 400)}
                          alt={item.album.title}
                          fill
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover group-hover:scale-110 transition-transform duration-700"
                        />

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                        <div className="absolute bottom-0 left-0 right-0 p-4 translate-y-full group-hover:translate-y-0 transition-transform duration-500">
                          <h4 className="text-white font-bold text-lg">{item.album.title}</h4>
                        </div>
                      </div>

                      <CardContent className="p-4 bg-gradient-to-r from-black/60 to-black/40">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <div className="flex items-center gap-2 text-sm text-white/80">
                            <MapPin className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span className="line-clamp-1">{item.album.location || '未知地点'}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-white/60">
                            <Calendar className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span>{formatDate(item.album.date)}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Link>
                  ) : (
                    <Card
                      key={item.photo.id}
                      className="photo-card group border-0 rounded-none bg-black/40 backdrop-blur-sm hover:bg-black/60 transition-all duration-500 cursor-pointer overflow-hidden"
                      style={{ ['--pc-delay' as string]: `${idx * 40}ms` }}
                      onClick={(event) => {
                        const thumb = event.currentTarget.querySelector<HTMLElement>('[data-photo-thumb]');
                        if (thumb) {
                          beginPhotoTransition(thumb, item.photo);
                        }
                        router.push(`/photos/${item.photo.id}`);
                      }}
                    >
                      <div data-photo-thumb className="relative aspect-[4/3] overflow-hidden">
                        <Image
                          src={sizedImageUrl(item.photo.image_url, 400)}
                          alt={item.photo.title}
                          fill
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover group-hover:scale-110 transition-transform duration-700"
                        />

                        {item.photo.category && (
                          <div className="absolute top-2 right-2 flex flex-wrap gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                            {item.photo.category.split(',').map((catId) => {
                              const cat = categories.find(c => c.id === catId);
                              if (!cat) return null;
                              return (
                                <span key={catId} className="px-2 py-0.5 text-xs bg-black/60 text-[#CEA472] backdrop-blur-sm">
                                  {cat.name}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                        <div className="absolute bottom-0 left-0 right-0 p-4 translate-y-full group-hover:translate-y-0 transition-transform duration-500">
                          <h4 className="text-white font-bold text-lg">{item.photo.title}</h4>
                        </div>
                      </div>

                      <CardContent className="p-4 bg-gradient-to-r from-black/60 to-black/40">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <div className="flex items-center gap-2 text-sm text-white/80">
                            <MapPin className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span className="line-clamp-1">{getRegionName(item.photo)}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm text-white/60">
                            <Calendar className="w-4 h-4 text-[#CEA472] flex-shrink-0" />
                            <span>{formatDate(item.photo.date, item.photo.is_yearly)}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ),
                )}
              </div>
            )}
          </main>
        </div>
        </div>
      </div>

      {/* 密码验证弹窗 */}
      <Dialog open={isPasswordOpen} onOpenChange={setIsPasswordOpen}>
        <DialogContent className="bg-[#0a0a0f] border-[#CEA472]/30 text-white max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#CEA472]">
              <Lock className="w-5 h-5" />
              管理员验证
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="photo-password" className="text-[#FFFFFF]/80">
                请输入管理密码
              </Label>
              <Input
                id="photo-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError(false);
                }}
                onKeyDown={(e) => e.key === 'Enter' && handlePasswordSubmit()}
                placeholder="输入密码..."
                className="bg-black/40 border-[#CEA472]/30 text-white placeholder:text-white/40 focus:border-[#CEA472]"
              />
              {passwordError && (
                <p className="text-red-400 text-sm">密码错误，请重试</p>
              )}
            </div>
            <div className="flex gap-3 justify-end">
              <Button
                variant="outline"
                onClick={() => setIsPasswordOpen(false)}
                className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]"
              >
                取消
              </Button>
              <Button
                onClick={handlePasswordSubmit}
                className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f]"
              >
                确认
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 管理弹窗 */}
      <Dialog open={isManageOpen} onOpenChange={setIsManageOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-[#0a0a0f] border-[#CEA472]/20">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#CEA472]" />
              照片管理
            </DialogTitle>
          </DialogHeader>
          
          <div className="space-y-6">
            {/* 添加照片按钮 */}
            <Button
              onClick={() => {
                setIsAddPhotoOpen(true);
              }}
              className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f]"
            >
              <Plus className="w-4 h-4 mr-2" />
              添加照片
            </Button>

            {/* 照片列表 */}
            <div className="space-y-4">
              {photos.map((photo) => (
                <div key={photo.id} className="flex items-center gap-4 p-4 bg-black/40 rounded-lg border border-[#CEA472]/10">
                  <div className="w-20 h-20 relative rounded overflow-hidden flex-shrink-0">
                    <Image src={photo.image_url} alt={photo.title} fill className="object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-white font-medium truncate">{photo.title}</h4>
                    <p className="text-gray-400 text-sm">{getRegionName(photo)} · {formatDate(photo.date, photo.is_yearly)}</p>
                    <div className="flex gap-1 mt-1">
                      {photo.category?.split(',').map(catId => {
                        const cat = categories.find(c => c.id === catId);
                        return cat ? <span key={catId} className="text-xs text-[#CEA472]">{cat.name}</span> : null;
                      })}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => handleOpenEdit(photo)} className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]">
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDeletePhoto(photo.id)} className="border-red-500/30 text-red-500 hover:bg-red-500/10 hover:text-red-500">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 添加照片弹窗 */}
      <Dialog open={isAddPhotoOpen} onOpenChange={setIsAddPhotoOpen}>
        <DialogContent className="sm:max-w-lg bg-[#0a0a0f] border-[#CEA472]/20">
          <DialogHeader>
            <DialogTitle className="text-white">添加照片</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-gray-400">照片标题</Label>
              <Input
                value={newPhoto.title}
                onChange={(e) => setNewPhoto(prev => ({ ...prev, title: e.target.value }))}
                className="bg-black/40 border-[#CEA472]/30 text-white"
                placeholder="请输入标题"
              />
            </div>

            <div>
              <Label className="text-gray-400">地点</Label>
              <select
                value={newPhoto.regionId || ''}
                onChange={(e) => setNewPhoto(prev => ({ ...prev, regionId: Number(e.target.value) }))}
                className="w-full px-3 py-2 bg-black/40 border border-[#CEA472]/30 rounded-md text-white"
              >
                <option value="">请选择地点</option>
                {renderRegionOptions(regions)}
              </select>
            </div>

            <div>
              <Label className="text-gray-400">日期（年-月）</Label>
              <Input
                type="month"
                value={newPhoto.yearMonth}
                onChange={(e) => setNewPhoto(prev => ({ ...prev, yearMonth: e.target.value }))}
                className="bg-black/40 border-[#CEA472]/30 text-white"
              />
            </div>

            <div>
              <Label className="text-gray-400">分类</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => togglePhotoCategory(cat.id)}
                    className={`px-3 py-1 rounded-full text-sm transition-all border ${
                      newPhoto.categories?.includes(cat.id)
                        ? 'bg-[#CEA472] text-[#0a0a0f] border-[#CEA472]'
                        : 'bg-white/5 text-gray-400 hover:bg-white/10 border-[#CEA472]/20'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="text-gray-400">照片</Label>
              <div className="mt-2">
                {newPhoto.image ? (
                  <div className="relative w-full aspect-video rounded-lg overflow-hidden">
                    <Image src={newPhoto.image} alt="预览" fill className="object-cover" />
                    <button
                      onClick={() => setNewPhoto(prev => ({ ...prev, image: '', imageKey: '' }))}
                      className="absolute top-2 right-2 p-1 bg-black/60 rounded-full text-white hover:bg-black/80"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center w-full aspect-video border-2 border-dashed border-[#CEA472]/30 rounded-lg cursor-pointer hover:border-[#CEA472]/50 transition-colors">
                    {isUploading ? (
                      <Loader2 className="w-8 h-8 text-[#CEA472] animate-spin" />
                    ) : (
                      <>
                        <Upload className="w-8 h-8 text-[#CEA472]/50" />
                        <span className="text-gray-400 text-sm mt-2">点击上传照片</span>
                      </>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageUpload}
                    />
                  </label>
                )}
              </div>
            </div>

            <div>
              <Label className="text-gray-400">链接（可选）</Label>
              <Input
                value={newPhoto.url}
                onChange={(e) => setNewPhoto(prev => ({ ...prev, url: e.target.value }))}
                className="bg-black/40 border-[#CEA472]/30 text-white"
                placeholder="点击照片跳转的链接"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                onClick={handleAddPhoto}
                disabled={isSaving || !newPhoto.title || !newPhoto.regionId || !newPhoto.yearMonth || !newPhoto.image || !newPhoto.categories?.length}
                className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f]"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : '添加'}
              </Button>
              <Button variant="outline" onClick={() => setIsAddPhotoOpen(false)} className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]">
                取消
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 编辑照片弹窗 */}
      <Dialog open={isEditPhotoOpen} onOpenChange={setIsEditPhotoOpen}>
        <DialogContent className="sm:max-w-lg bg-[#0a0a0f] border-[#CEA472]/20">
          <DialogHeader>
            <DialogTitle className="text-white">编辑照片</DialogTitle>
          </DialogHeader>
          {editingPhoto && (
            <div className="space-y-4">
              <div>
                <Label className="text-gray-400">照片标题</Label>
                <Input
                  value={editingPhoto.title}
                  onChange={(e) => setEditingPhoto(prev => prev ? ({ ...prev, title: e.target.value }) : null)}
                  className="bg-black/40 border-[#CEA472]/30 text-white"
                />
              </div>

              <div>
                <Label className="text-gray-400">地点</Label>
                <select
                  value={editingPhoto.region_id || ''}
                  onChange={(e) => setEditingPhoto(prev => prev ? ({ ...prev, region_id: Number(e.target.value) }) : null)}
                  className="w-full px-3 py-2 bg-black/40 border border-[#CEA472]/30 rounded-md text-white"
                >
                  <option value="">请选择地点</option>
                  {renderRegionOptions(regions)}
                </select>
              </div>

              <div>
                <Label className="text-gray-400">日期（年-月）</Label>
                <Input
                  type="month"
                  value={editingPhoto.date}
                  onChange={(e) => setEditingPhoto(prev => prev ? ({ ...prev, date: e.target.value }) : null)}
                  className="bg-black/40 border-[#CEA472]/30 text-white"
                />
              </div>

              <div>
                <Label className="text-gray-400">分类</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => toggleEditPhotoCategory(cat.id)}
                      className={`px-3 py-1 rounded-full text-sm transition-all border ${
                        editingPhoto.category?.split(',').includes(cat.id)
                          ? 'bg-[#CEA472] text-[#0a0a0f] border-[#CEA472]'
                          : 'bg-white/5 text-gray-400 hover:bg-white/10 border-[#CEA472]/20'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label className="text-gray-400">照片</Label>
                <div className="mt-2">
                  <div className="relative w-full aspect-video rounded-lg overflow-hidden">
                    <Image src={editingPhoto.image_url} alt="预览" fill className="object-cover" />
                    <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 hover:opacity-100 transition-opacity cursor-pointer">
                      {isUploading ? (
                        <Loader2 className="w-8 h-8 text-[#CEA472] animate-spin" />
                      ) : (
                        <Upload className="w-8 h-8 text-white" />
                      )}
                      <input
                        ref={editFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleEditImageUpload}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <Label className="text-gray-400">链接（可选）</Label>
                <Input
                  value={editingPhoto.url || ''}
                  onChange={(e) => setEditingPhoto(prev => prev ? ({ ...prev, url: e.target.value }) : null)}
                  className="bg-black/40 border-[#CEA472]/30 text-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  onClick={handleUpdatePhoto}
                  disabled={isSaving}
                  className="bg-[#CEA472] hover:bg-[#CEA472]/80 text-[#0a0a0f]"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : '保存'}
                </Button>
                <Button variant="outline" onClick={() => setIsEditPhotoOpen(false)} className="border-[#CEA472]/30 text-[#CEA472] hover:bg-[#CEA472]/10 hover:text-[#CEA472]">
                  取消
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// 默认导出：用 Suspense 包裹主组件
export default function PhotoGallery() {
  return (
    <Suspense fallback={<PhotoGalleryLoading />}>
      <PhotoGalleryContent />
    </Suspense>
  );
}
