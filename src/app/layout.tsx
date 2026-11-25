import type { Metadata } from 'next';
import './globals.css';
import { GlobalBackground } from '@/components/global-background';
import { GlobalNav } from '@/components/global-nav';
import { SmoothScroll } from '@/components/smooth-scroll';

export const metadata: Metadata = {
  title: {
    default: 'Tobi Lou | 无远弗届',
    template: '%s | Tobi Lou',
  },
  description:
    'Tobi Lou 的个人旅行主页，记录世界各地的精彩瞬间，分享旅行照片与视频。志之所趋，无远弗届。',
  keywords: [
    'Tobi Lou',
    '旅行',
    '摄影',
    '旅行照片',
    '旅行视频',
    '个人主页',
    '游记',
    '摄影作品',
    '世界探索',
    '无远弗届',
  ],
  authors: [{ name: 'Tobi Lou' }],
  alternates: {
    canonical: 'https://tobilou.top/',
  },
  openGraph: {
    title: 'Tobi Lou | 无远弗届',
    description:
      '志之所趋，无远弗届',
    siteName: 'Tobi Lou',
    locale: 'zh_CN',
    type: 'website',
    url: 'https://tobilou.top/',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className={`antialiased`}>
        {/* 首屏背景图唯一预加载入口，组件内不再重复触发 */}
        <link
          rel="preload"
          as="image"
          href="/assets/background.webp"
          imageSrcSet="/assets/background.webp 1600w"
          imageSizes="100vw"
          fetchPriority="high"
        />
        <SmoothScroll />
        <GlobalBackground />
        <GlobalNav />
        {children}
      </body>
    </html>
  );
}
