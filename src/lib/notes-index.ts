import data from '@/content/notes-index.json';

export interface NoteMeta {
  slug: string;
  title: string;
  destination: string;
  date: string;
  cover: string;
  coverWidth: number;
  coverHeight: number;
  source: string;
  order: number;
  summary: string;
}

export const notesIndex: NoteMeta[] = (data as NoteMeta[])
  .slice()
  .sort((a, b) => a.order - b.order);

export function formatNoteDate(date: string): string {
  const [year, month] = date.split('-');
  return `${year}年${Number(month)}月`;
}
