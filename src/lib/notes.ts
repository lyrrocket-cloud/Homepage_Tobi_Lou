import fs from 'node:fs';
import path from 'node:path';
import { notesIndex, type NoteMeta } from '@/lib/notes-index';

export type { NoteMeta };
export { formatNoteDate } from '@/lib/notes-index';

export const notes: NoteMeta[] = notesIndex;

export function getNoteMeta(slug: string): NoteMeta | undefined {
  return notes.find((n) => n.slug === slug);
}

/** 读取静态 Markdown 正文（去掉 frontmatter） */
export function getNoteBody(slug: string): string {
  const file = path.join(process.cwd(), 'content', 'notes', `${slug}.md`);
  const raw = fs.readFileSync(file, 'utf8');
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
}

/** 读取图片原始宽高，用于详情页防 CLS */
export function getImageSizes(): Record<string, { w: number; h: number }> {
  const file = path.join(process.cwd(), 'content', 'notes-images.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
