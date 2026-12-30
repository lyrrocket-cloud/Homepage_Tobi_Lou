'use client';

import Link from 'next/link';

// 旅行集二级入口：旅程（一级列表）/ 照片汇总 / 活动汇总，三者在同一视图内互达
const ITEMS = [
  { key: 'notes', href: '/notes', label: '旅程' },
  { key: 'photos', href: '/photos', label: '照片汇总' },
  { key: 'activities', href: '/activities', label: '活动汇总' },
] as const;

export type CollectionSection = (typeof ITEMS)[number]['key'];

interface CollectionSubnavProps {
  current: CollectionSection;
}

// 纯文字切换条（无背景、无胶囊），与顶部导航区分成「次级」观感：
// 选中项挂一条 2px 金色下划线，宽度跟随文字；内容边界由父容器决定
export function CollectionSubnav({ current }: CollectionSubnavProps) {
  return (
    <div>
      <div className="flex items-center gap-5 text-sm md:gap-7">
        {ITEMS.map(item => {
          const active = item.key === current;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`relative inline-flex items-center transition-colors ${
                active ? 'text-[#CEA472]' : 'text-white/60 hover:text-[#CEA472]'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 right-0 -bottom-1.5 h-[2px] bg-[#CEA472]"
                />
              )}
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-white/35">
        照片汇总与活动汇总都由各段旅程汇总而成
      </p>
    </div>
  );
}
