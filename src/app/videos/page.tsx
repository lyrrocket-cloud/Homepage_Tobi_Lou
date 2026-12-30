import type { Metadata } from 'next';
import { CollectionSubnav } from '@/components/collection-subnav';
import { CONTENT_SHELL_CLASS } from '@/lib/layout-widths';

export const metadata: Metadata = {
  title: '旅行集 · 视频',
  description: '旅行影像与短片合集。',
};

export default function VideosPage() {
  return (
    <main className="relative z-10 min-h-screen pt-14 pb-24">
      <div className={CONTENT_SHELL_CLASS}>
        <CollectionSubnav current="videos" />
      </div>
      <div className={`${CONTENT_SHELL_CLASS} pt-10`}>
        <p className="text-[12px] leading-none tracking-[0.08em] text-white/35">
          视频内容整理中
        </p>
      </div>
    </main>
  );
}
