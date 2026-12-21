import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin, Calendar, ExternalLink } from 'lucide-react';
import { notes, getNoteMeta, getNoteBody, getImageSizes, formatNoteDate } from '@/lib/notes';
import { NoteContent } from '@/components/note-content';
import { sizedImageUrl } from '@/lib/image-url';
import { CONTENT_MAX_WIDTH_CLASS, READING_MAX_WIDTH_CLASS } from '@/lib/layout-widths';

export const dynamicParams = false;

export function generateStaticParams() {
  return notes.map((note) => ({ slug: note.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const note = getNoteMeta(slug);
  if (!note) return { title: '游记' };

  return {
    title: note.title,
    description: note.summary,
    openGraph: {
      title: note.title,
      description: note.summary,
      images: [new URL(note.cover, 'https://tobilou.top').toString()],
      type: 'article',
    },
  };
}

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const note = getNoteMeta(slug);
  if (!note) notFound();

  const body = getNoteBody(slug);
  const imageSizes = getImageSizes();

  return (
    <main className="relative z-10 min-h-screen pt-24 pb-16 px-4">
      <div className={`${CONTENT_MAX_WIDTH_CLASS} mx-auto`}>
        <div className="animate-section-in" style={{ animationDelay: '200ms' }}>
          <Link
            href="/notes"
            className="inline-flex items-center gap-2 text-sm text-[#CEA472] hover:text-[#CEA472]/80 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </Link>
        </div>

        <div className="mt-6 animate-section-in" style={{ animationDelay: '300ms' }}>
          <div className="relative w-full overflow-hidden bg-black/40 border border-[#CEA472]/20">
            <Image
              src={sizedImageUrl(note.cover, 1600)}
              alt={note.title}
              width={note.coverWidth}
              height={note.coverHeight}
              priority
              sizes="(max-width: 1024px) 100vw, 1440px"
              className="w-full h-auto"
            />
          </div>

          {/* 标题与正文同处一条居中的阅读列：封面更宽，正文行宽仍可控 */}
          <div className={`mt-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 ${READING_MAX_WIDTH_CLASS} mx-auto`}>
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-white">{note.title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-white/70">
                <span className="inline-flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#CEA472]" />
                  {note.destination}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#CEA472]" />
                  {formatNoteDate(note.date)}
                </span>
              </div>
            </div>
            <a
              href={note.source}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-[#CEA472]/80 hover:text-[#CEA472] transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              马蜂窝原文
            </a>
          </div>
        </div>

        <div className={`mt-10 animate-section-in ${READING_MAX_WIDTH_CLASS} mx-auto`} style={{ animationDelay: '400ms' }}>
          <NoteContent markdown={body} imageSizes={imageSizes} />
        </div>

        <footer className="mt-16 text-center animate-section-in" style={{ animationDelay: '500ms' }}>
          <Link
            href="/notes"
            className="inline-flex items-center gap-2 text-sm text-[#CEA472] hover:text-[#CEA472]/80 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回旅行集
          </Link>
        </footer>
      </div>
    </main>
  );
}
