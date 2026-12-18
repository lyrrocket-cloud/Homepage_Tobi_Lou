import type { Metadata } from 'next';
import PhotoGallery from './photos-page-client';

export const metadata: Metadata = {
  title: '影像集',
  description: '按年份与分类归档的旅行影像集，一路走过的风景都在这里。',
};

export default function PhotosPage() {
  return <PhotoGallery />;
}
