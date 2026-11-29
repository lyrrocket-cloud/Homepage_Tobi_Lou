import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin, Calendar, ExternalLink } from 'lucide-react';
import { notes, getNoteMeta, getNoteBody, getImageSizes, formatNoteDate } from '@/lib/notes';
import { NoteContent } from '@/components/note-content';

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
  if (!note) return { title: '游记 | Tobi Lou' };

  return {
    title: `${note.title} | Tobi Lou`,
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
    <main className="relative z-10 min-h-screen pt-28 pb-24 px-4">
      <article className="max-w-3xl mx-auto">
        <Link
          href="/notes"
          className="inline-flex items-center gap-2 text-sm text-[#FFFFFF]/50 hover:text-[#CEA472] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回游记集
        </Link>

        <header className="mt-8">
          <h1 className="text-3xl md:text-5xl font-bold leading-tight text-white">
            {note.title}
          </h1>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#FFFFFF]/50">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#CEA472]" />
              {note.destination}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#CEA472]" />
              {formatNoteDate(note.date)}
            </span>
          </div>
        </header>

        <div className="mt-8 overflow-hidden rounded-2xl border border-[#CEA472]/20">
          <Image
            src={note.cover}
            alt={note.title}
            width={note.coverWidth}
            height={note.coverHeight}
            priority
            sizes="(max-width: 768px) 100vw, 768px"
            className="w-full h-auto"
          />
        </div>

        <div className="mt-10 border-t border-[#CEA472]/15 pt-10">
          <NoteContent markdown={body} imageSizes={imageSizes} />
        </div>

        <footer className="mt-16 flex flex-col items-center gap-4 border-t border-white/10 pt-8 text-sm text-[#FFFFFF]/40">
          <a
            href={note.source}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[#CEA472] transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            查看马蜂窝原文
          </a>
          <Link href="/notes" className="hover:text-[#CEA472] transition-colors">
            返回游记集
          </Link>
        </footer>
      </article>
    </main>
  );
}
