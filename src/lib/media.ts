// Uploads one file for a course: ask the server for a signed link, send the file straight to storage with progress,
// then tell the server it arrived. Returns the stored file, or an error a person can act on.
import { MEDIA_TYPES, mediaMarkup, mediaProblem, type MediaKind } from '../../shared/media';

export interface StoredMedia { id: string; name: string; type: string; size: number; kind: MediaKind; status: 'pending' | 'ready'; at: number; used?: boolean }

// Some systems give Office files and m4a no type, or a different one; the file name settles it.
const BY_EXT: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  m4a: 'audio/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', zip: 'application/zip',
};
export const typeOf = (f: File) => (MEDIA_TYPES[f.type] ? f.type : BY_EXT[f.name.split('.').pop()?.toLowerCase() ?? ''] ?? f.type);

async function json(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Something went wrong (${r.status})`);
  return j;
}

function put(url: string, file: File, type: string, onProgress: (pct: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Storage refused the file (${x.status}). If this keeps happening, check the bucket's CORS setting (npm run media:setup).`)));
    x.onerror = () => reject(new Error('The upload did not reach storage. Check your connection; if it keeps failing, run npm run media:setup to allow this site in the bucket CORS rules.'));
    x.onabort = () => reject(new Error('Upload cancelled.'));
    signal?.addEventListener('abort', () => x.abort());
    x.send(file);
  });
}

export async function uploadMedia(courseId: string, file: File, onProgress: (pct: number) => void, signal?: AbortSignal, startUrl = `/api/admin/courses/${courseId}/media`): Promise<StoredMedia> {
  const type = typeOf(file);
  const p = mediaProblem(file.name, type, file.size);
  if (p) throw new Error(`${file.name}: ${p}`);
  const start = await json('POST', startUrl, { name: file.name, type, size: file.size });
  await put(start.uploadUrl as string, file, type, onProgress, signal);
  const done = await json('POST', `/api/admin/media/${(start.media as StoredMedia).id}/complete`);
  return done.media as StoredMedia;
}

/** A picture a reviewer adds to their feedback. Returns the Markdown line that shows it. */
export async function uploadFeedbackImage(courseId: string, file: File): Promise<string> {
  const m = await uploadMedia(courseId, file, () => undefined, undefined, `/api/courses/${encodeURIComponent(courseId)}/feedback-image`);
  return mediaMarkup(m);
}
