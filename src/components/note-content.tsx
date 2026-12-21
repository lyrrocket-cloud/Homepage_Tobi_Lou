import Image from 'next/image';
import { sizedImageUrl } from '@/lib/image-url';

interface ImageSize {
  w: number;
  h: number;
}

interface NoteContentProps {
  markdown: string;
  imageSizes: Record<string, ImageSize>;
}

type Block =
  | { type: 'p'; text: string }
  | { type: 'h'; level: number; text: string }
  | { type: 'img'; src: string; alt: string }
  | { type: 'li'; text: string }
  | { type: 'quote'; text: string };

function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    blocks.push({ type: 'p', text: buffer.join(' ').trim() });
    buffer = [];
  };

  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }

    const imageMatch = line.match(/^!\[(.*?)\]\((\S+?)\)$/);
    if (imageMatch) {
      flush();
      blocks.push({ type: 'img', alt: imageMatch[1].trim(), src: imageMatch[2] });
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flush();
      blocks.push({ type: 'h', level: headingMatch[1].length, text: headingMatch[2].trim() });
      continue;
    }

    const listMatch = line.match(/^[-*]\s+(.*)$/);
    if (listMatch) {
      flush();
      blocks.push({ type: 'li', text: listMatch[1].trim() });
      continue;
    }

    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flush();
      blocks.push({ type: 'quote', text: quoteMatch[1].trim() });
      continue;
    }

    buffer.push(line);
  }

  flush();
  return blocks;
}

export function NoteContent({ markdown, imageSizes }: NoteContentProps) {
  const blocks = parseMarkdown(markdown);

  return (
    <div className="note-article">
      {blocks.map((block, index) => {
        if (block.type === 'img') {
          const size = imageSizes[block.src] ?? { w: 1200, h: 800 };
          return (
            <figure key={index} className="my-8">
              <Image
                src={sizedImageUrl(block.src, 1200)}
                alt={block.alt || '游记配图'}
                width={size.w}
                height={size.h}
                sizes="(max-width: 768px) 100vw, 960px"
                className="w-full h-auto"
              />
              {block.alt ? (
                <figcaption className="mt-2 text-center text-sm text-[#FFFFFF]/40">
                  {block.alt}
                </figcaption>
              ) : null}
            </figure>
          );
        }

        if (block.type === 'h') {
          if (block.level <= 2) {
            return (
              <h2 key={index} className="mt-12 mb-4 text-2xl md:text-3xl font-bold text-[#CEA472]">
                {block.text}
              </h2>
            );
          }
          return (
            <h3 key={index} className="mt-8 mb-3 text-xl md:text-2xl font-semibold text-[#FFFFFF]/90">
              {block.text}
            </h3>
          );
        }

        if (block.type === 'li') {
          return (
            <div key={index} className="flex gap-3 text-[17px] leading-8 text-[#FFFFFF]/80">
              <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-[#CEA472]" />
              <span>{block.text}</span>
            </div>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote
              key={index}
              className="border-l-2 border-[#CEA472]/60 pl-4 text-[#FFFFFF]/60 italic leading-8"
            >
              {block.text}
            </blockquote>
          );
        }

        return (
          <p key={index} className="text-[17px] leading-8 text-[#FFFFFF]/80">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
