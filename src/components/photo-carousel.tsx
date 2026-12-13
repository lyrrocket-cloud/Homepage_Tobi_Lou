'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { sizedImageUrl } from '@/lib/image-url';

export interface Photo {
  id: number;
  title: string;
  location: string;
  date: string;
  image_url: string;
  url: string;
  region_id?: number;
  category?: string;
}

interface PhotoCarouselProps {
  photos: Photo[];
  isLoading?: boolean;
  hrefBuilder?: (photo: Photo) => string;
  imageSrcBuilder?: (photo: Photo) => string;
}

/**
 * 计算某张图相对当前索引的位置：0 = 居中，+1 = 右侧一张，-1 = 左侧一张…
 * 采用居中取模，首尾可以无缝循环。
 */
function getSlideOffset(index: number, current: number, total: number) {
  if (total === 0) return 0;
  const half = Math.floor(total / 2);
  let offset = (index - current + half) % total;
  if (offset < 0) offset += total;
  return offset - half;
}

export function PhotoCarousel({ photos, isLoading = false, hrefBuilder, imageSrcBuilder }: PhotoCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [decodedSources, setDecodedSources] = useState<Set<string>>(new Set());
  const decodedRef = useRef<Set<string>>(new Set());
  const srcOf = imageSrcBuilder ?? ((photo: Photo) => sizedImageUrl(photo.image_url, 900));
  // 全部照片解码完成后才展示，避免逐张出现
  const arePhotosReady =
    photos.length > 0 &&
    photos.every((photo) => decodedSources.has(srcOf(photo)));

  // 预加载全部轮播图（900px 稿）
  // 注意：photos 可能在解码途中变化（例如设置异步加载后重新生成卡片），
  // 这里不能在清理时丢弃已完成的解码结果，否则 decodedRef 已标记但状态永远为空，会卡在骨架屏。
  useEffect(() => {
    if (photos.length === 0) return;

    photos.forEach((photo) => {
      const src = srcOf(photo);
      if (decodedRef.current.has(src)) return;
      decodedRef.current.add(src);

      const image = new window.Image();
      image.src = src;
      image
        .decode()
        .catch(() => undefined)
        .then(() => {
          setDecodedSources((previous) => {
            if (previous.has(src)) return previous;
            const next = new Set(previous);
            next.add(src);
            return next;
          });
        });
    });
  }, [photos]);

  // 触摸滑动
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef(0);

  // 自动轮播：等首批照片完整解码后再开始计时
  useEffect(() => {
    if (!isAutoPlaying || photos.length <= 1 || !arePhotosReady) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % photos.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isAutoPlaying, photos.length, arePhotosReady]);

  const goNext = () => {
    setIsAutoPlaying(false);
    setCurrentIndex((prev) => (prev + 1) % photos.length);
  };
  const goPrev = () => {
    setIsAutoPlaying(false);
    setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  // 触摸处理
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    touchDeltaX.current = e.touches[0].clientX - touchStartX.current;
  };
  const handleTouchEnd = () => {
    if (touchStartX.current === null) return;
    const delta = touchDeltaX.current;
    if (Math.abs(delta) > 50) {
      if (delta < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
    touchDeltaX.current = 0;
  };

  // 记住上一次渲染的偏移，用于判断是否为「一步」滑动（一步才做动画）
  const prevOffsetsRef = useRef<number[]>([]);
  useEffect(() => {
    prevOffsetsRef.current = photos.map((_, i) =>
      getSlideOffset(i, currentIndex, photos.length)
    );
  });

  // ===== 数据请求和照片解码期间都保留骨架屏 =====
  if (isLoading || (photos.length > 0 && !arePhotosReady)) {
    return (
      <div className="carousel-content-enter">
        {/* 占位容器尺寸与真实舞台一致，加载时不会塌陷 */}
        <div className="carousel-skeleton skeleton-breathe flex items-stretch bg-black/30">
          {/* 左预览骨架（延伸到页面左边缘） */}
          <div className="hidden md:block flex-1 relative">
            <div className="absolute inset-0 skeleton-shimmer opacity-70" />
            <div className="absolute inset-0 bg-black/40" />
          </div>

          {/* 主图骨架 —— 3:2 */}
          <div className="relative w-full md:w-[var(--sw)] md:shrink-0">
            <div className="absolute inset-0 skeleton-shimmer" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            {/* 底部信息条占位 */}
            <div className="absolute bottom-0 left-0 right-0 p-4 md:p-8">
              <div className="h-6 md:h-8 w-48 md:w-64 rounded-md skeleton-shimmer mb-2 md:mb-3" />
              <div className="h-3 md:h-4 w-32 md:w-44 rounded-md skeleton-shimmer" />
            </div>
          </div>

          {/* 右预览骨架（延伸到页面右边缘） */}
          <div className="hidden md:block flex-1 relative">
            <div className="absolute inset-0 skeleton-shimmer opacity-70" />
            <div className="absolute inset-0 bg-black/40" />
          </div>
        </div>

        {/* 底部翻页占位 */}
        <div className="mt-2 flex items-center justify-center gap-4 md:mt-3">
          <div className="h-4 w-4 rounded-sm skeleton-shimmer" />
          <div className="h-3 w-20 rounded-sm skeleton-shimmer" />
          <div className="h-4 w-4 rounded-sm skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (photos.length === 0) return null;

  const offsets = photos.map((_, i) =>
    getSlideOffset(i, currentIndex, photos.length)
  );
  // 只有「一步」之内的位移才播放滑动动画，避免远距离跳转穿屏
  const animateFlags = offsets.map((offset, i) => {
    const prev = prevOffsetsRef.current[i];
    return prev === undefined || Math.abs(offset - prev) <= 1;
  });

  return (
    <div className="carousel-content-enter">
      {/* 滑动轨道：每张卡片等宽，整排平移一格 —— 右侧卡片滑入中心，当前卡片滑向左侧 */}
      <div
        className="carousel-stage"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {photos.map((photo, index) => {
          const offset = offsets[index];
          const isActive = offset === 0;
          return (
            <div
              key={photo.id}
              className={`carousel-slide ${
                animateFlags[index] ? '' : 'carousel-slide-snap'
              } ${isActive ? 'z-20' : 'z-10'}`}
              style={{ transform: `translateX(calc(${offset} * var(--sw)))` }}
            >
              <Link
                href={hrefBuilder ? hrefBuilder(photo) : `/photos/${photo.id}`}
                className="relative block w-full h-full"
                onClick={() => setIsAutoPlaying(false)}
                tabIndex={isActive ? 0 : -1}
                aria-hidden={!isActive}
              >
                <Image
                  src={srcOf(photo)}
                  alt={photo.title}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, min(900px, 60vw)"
                  loading={index === 0 ? 'eager' : 'lazy'}
                />
                {/* 渐变遮罩 */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/10" />
                {/* 非当前图的压暗遮罩 */}
                <div
                  className={`absolute inset-0 bg-black/45 transition-opacity duration-500 ${
                    isActive ? 'opacity-0' : 'opacity-100'
                  }`}
                />

                {/* 照片信息 —— 仅当前图显示 */}
                <div
                  className={`absolute bottom-0 left-0 right-0 p-4 md:p-8 text-left transition-opacity duration-300 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <h3 className="text-xl md:text-3xl font-bold text-white mb-1 md:mb-2 drop-shadow-md">
                    {photo.title}
                  </h3>
                  <div className="text-white/85 text-xs md:text-sm drop-shadow-md">
                    {photo.location} {photo.date}
                  </div>
                </div>
              </Link>
            </div>
          );
        })}

        {/* 左右点击热区（桌面端）：位于两侧预览之上 */}
        <div
          className="hidden md:block absolute inset-y-0 left-0 z-30 cursor-pointer group"
          style={{ width: 'calc((100% - var(--sw)) / 2)' }}
          onClick={goPrev}
          aria-label="上一张"
        />
        <div
          className="hidden md:block absolute inset-y-0 right-0 z-30 cursor-pointer group"
          style={{ width: 'calc((100% - var(--sw)) / 2)' }}
          onClick={goNext}
          aria-label="下一张"
        />
      </div>

      {/* 底部翻页：页码 + 左右箭头，与行程页分页器保持一致 */}
      <div className="mt-2 flex items-center justify-center gap-4 md:mt-3">
        <button
          type="button"
          tabIndex={photos.length > 1 ? 0 : -1}
          aria-hidden={photos.length <= 1}
          disabled={photos.length <= 1}
          aria-label="上一项"
          onClick={goPrev}
          className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
        >
          ←
        </button>
        <span className="min-w-20 text-center text-xs tabular-nums tracking-wider text-[#CEA472]/80">
          {String(currentIndex + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
        </span>
        <button
          type="button"
          tabIndex={photos.length > 1 ? 0 : -1}
          aria-hidden={photos.length <= 1}
          disabled={photos.length <= 1}
          aria-label="下一项"
          onClick={goNext}
          className="-my-2.5 px-3 py-2.5 text-sm text-white/40 transition-colors hover:text-[#CEA472] disabled:pointer-events-none disabled:opacity-20"
        >
          →
        </button>
      </div>
    </div>
  );
}
