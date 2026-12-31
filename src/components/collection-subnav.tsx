'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

// 旅行集二级入口：总览（旅程）/ 照片 / 视频 / 活动，四者在同一视图内互达
const ITEMS = [
  { key: 'notes', href: '/notes', label: '总览' },
  { key: 'photos', href: '/photos', label: '照片' },
  { key: 'videos', href: '/videos', label: '视频' },
  { key: 'activities', href: '/activities', label: '活动' },
] as const;

export type CollectionSection = (typeof ITEMS)[number]['key'];

// 桌面端保持纯文字静态条（无背景、无胶囊）；手机端是吸顶的渐隐雾带：
// 无底色边界、无分割线，四项紧凑居中成组，下滑隐藏、上滑回位，动效只做位移与淡出
const CONTAINER_CLASS =
  'flex h-11 items-center gap-7 text-[12px] leading-none tracking-[0.08em] ' +
  'max-md:sticky max-md:top-[44px] max-md:z-30 max-md:-mx-4 max-md:-mt-3 max-md:h-14 max-md:justify-center max-md:gap-6 max-md:px-4 ' +
  'max-md:bg-[linear-gradient(to_bottom,rgba(10,10,15,0.72)_0%,rgba(10,10,15,0.4)_55%,rgba(10,10,15,0)_100%)] ' +
  'max-md:backdrop-blur-[8px] max-md:text-[13px] max-md:tracking-[0.04em] ' +
  'max-md:transition-[translate,opacity] max-md:duration-200 max-md:ease-[cubic-bezier(0.33,1,0.68,1)] ' +
  'max-md:motion-reduce:transition-none';

// 「减少动态效果」下不做位移与淡出，始终可见
const HIDDEN_CLASS =
  'max-md:-translate-y-full max-md:opacity-0 max-md:motion-reduce:translate-y-0 max-md:motion-reduce:opacity-100';

interface CollectionSubnavProps {
  current: CollectionSection;
}

export function CollectionSubnav({ current }: CollectionSubnavProps) {
  const [hidden, setHidden] = useState(false);
  const [lastY, setLastY] = useState(0);

  // 滚动方向判定：下滑收条、上滑回位；rAF 节流，卸载时清干净监听与帧回调
  useEffect(() => {
    let frame = 0;

    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        if (y > lastY + 8 && y > 24) {
          setHidden(true);
        } else if (y < lastY - 8 || y < 24) {
          setHidden(false);
        }
        setLastY(y);
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [lastY]);

  return (
    <div className={`${CONTAINER_CLASS} ${hidden ? HIDDEN_CLASS : ''}`}>
      {ITEMS.map(item => {
        const active = item.key === current;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`block max-md:text-center transition-colors ${
              active ? 'text-[#CEA472]' : 'text-[#FFFFFF]/80 hover:text-[#CEA472]'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
