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
      <div className={`${CONTENT_SHELL_CLASS} grid min-h-[56svh] place-items-center`}>
        <div className="flex flex-col items-center">
          <span className="mb-3 block h-px w-6 bg-white/25" />
          <p className="text-[13px] leading-none tracking-[0.08em] text-white/55 [text-shadow:0_1px_10px_rgba(0,0,0,0.85)]">
            视频内容整理中
          </p>
        </div>
      </div>
    </main>
  );
}
