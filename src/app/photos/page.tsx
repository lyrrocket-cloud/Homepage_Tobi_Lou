import type { Metadata } from 'next';
import PhotoGallery from './photos-page-client';

export const metadata: Metadata = {
  title: '旅行集 · 照片汇总',
  description: '按年份与分类归档的旅行照片汇总，来自各段旅程。',
};

export default function PhotosPage() {
  return <PhotoGallery />;
}
