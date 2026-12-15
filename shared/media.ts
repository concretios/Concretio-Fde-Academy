// Pictures, videos, audio and documents in course lessons. The files live in object storage (Neon Object Storage,
// S3 compatible); the database keeps one row per file. Shared by the server (checks) and the editor (same checks
// first, and the markup it inserts).

export type MediaKind = 'image' | 'video' | 'audio' | 'file';
export type MediaStatus = 'pending' | 'ready';

export interface MediaRecord {
  id: string; courseId: string; key: string; name: string; type: string; size: number; kind: MediaKind;
  status: MediaStatus; by: string | null; at: number;
}

const MB = 1024 * 1024;
/** Largest file per kind. A video of 500 MB is about 40 minutes of 1080p screen recording. */
export const MEDIA_MAX: Record<MediaKind, number> = { image: 10 * MB, video: 500 * MB, audio: 100 * MB, file: 50 * MB };

/** Accepted types. SVG is left out on purpose: it can carry script. */
export const MEDIA_TYPES: Record<string, MediaKind> = {
  'image/png': 'image', 'image/jpeg': 'image', 'image/gif': 'image', 'image/webp': 'image',
  'video/mp4': 'video', 'video/webm': 'video', 'video/quicktime': 'video',
  'audio/mpeg': 'audio', 'audio/mp4': 'audio', 'audio/x-m4a': 'audio', 'audio/wav': 'audio', 'audio/x-wav': 'audio', 'audio/ogg': 'audio', 'audio/webm': 'audio',
  'application/pdf': 'file', 'text/plain': 'file', 'text/csv': 'file', 'application/zip': 'file', 'application/x-zip-compressed': 'file',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'file',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'file',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'file',
};
/** What the file picker offers. */
export const MEDIA_ACCEPT = Object.keys(MEDIA_TYPES).join(',') + ',.docx,.xlsx,.pptx,.m4a,.mov';

export const sizeLabel = (n: number) => (n >= MB ? `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Why this file cannot be uploaded, or null. */
export function mediaProblem(name: unknown, type: unknown, size: unknown): string | null {
  if (typeof name !== 'string' || !name.trim() || name.length > 200) return 'The file needs a name of at most 200 characters';
  const kind = typeof type === 'string' ? MEDIA_TYPES[type] : undefined;
  if (!kind) return 'This kind of file is not accepted. Use a picture (PNG, JPEG, GIF, WebP), a video (MP4, WebM, MOV), audio (MP3, M4A, WAV, OGG) or a document (PDF, Word, Excel, PowerPoint, text, CSV, ZIP).';
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return 'The file is empty';
  if (size > MEDIA_MAX[kind]) return `This ${kind === 'file' ? 'document' : kind} is ${sizeLabel(size)}; the most is ${sizeLabel(MEDIA_MAX[kind])}`;
  return null;
}

/** A safe last part for the storage key: letters, digits, dot, dash and underscore. */
export const safeFileName = (name: string) => name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+/, '').slice(-80) || 'file';

/**
 * The line put in a lesson. A picture uses the usual Markdown form; the others say what they are, so the reader can
 * draw a player or a download link without asking the server first.
 */
export function mediaMarkup(m: Pick<MediaRecord, 'id' | 'kind' | 'name'> & { type?: string }): string {
  const label = m.name.replace(/[[\]\n]/g, ' ').replace(/\.[a-z0-9]{2,5}$/i, '');
  // A PDF is read in the lesson itself (an inline viewer with a download link); every other document is a download.
  const word = m.type === 'application/pdf' ? 'pdf' : m.kind === 'image' ? '' : m.kind;
  return `!${word}[${label}](media:${m.id})`;
}

/** One media line in lesson text: ![caption](media:id), !video[title](media:id), !audio[..](..), !file[..](..). https links work too. */
export const MEDIA_LINE = /^!(video|audio|file|pdf)?\[([^\]\n]*)\]\((media:[\w-]{1,64}|https:\/\/[^\s)]+)\)\s*$/;
export const mediaSrc = (ref: string) => (ref.startsWith('media:') ? `/api/media/${ref.slice(6)}` : ref);
/** Media ids a lesson body uses, for showing which uploads are in use. */
export const mediaIdsIn = (text: string) => [...text.matchAll(/\(media:([\w-]{1,64})\)/g)].map((x) => x[1]!);
