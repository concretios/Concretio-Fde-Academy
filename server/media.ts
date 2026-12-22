// Object storage for lesson media: Neon Object Storage, or any S3 compatible store. The browser uploads straight to
// the bucket with a signed link and reads through one, so large videos never pass through this server.
//
// Settings (Neon writes the first four for you with `neon env pull`, or copy them from Connect > Storage):
//   AWS_ENDPOINT_URL_S3   for example https://br-xxxx.storage.c-2.us-east-2.aws.neon.tech
//   AWS_REGION            for example us-east-2
//   AWS_ACCESS_KEY_ID     the credential id (starts nak_live_)
//   AWS_SECRET_ACCESS_KEY the credential secret (starts nsk_live_)
//   MEDIA_BUCKET          the bucket name, for example academy-media
// With any of them missing, uploads are switched off and the editor says so.
import { mkdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface MediaStorage {
  /** A link the browser can PUT the file to, valid for a few minutes. */
  uploadUrl(key: string, type: string): Promise<string>;
  /** A link to read the file, valid for about an hour. download: offer it as a file with this name. */
  readUrl(key: string, opts: { type: string; download?: string }): Promise<string>;
  /** The stored size, or null when nothing is stored under the key. */
  size(key: string): Promise<number | null>;
  remove(key: string): Promise<void>;
}

export const UPLOAD_SECONDS = 30 * 60; // a 500 MB video on a slow line still fits
export const READ_SECONDS = 60 * 60;

export function mediaSettings() {
  const e = process.env;
  const s = { endpoint: e.AWS_ENDPOINT_URL_S3, region: e.AWS_REGION, id: e.AWS_ACCESS_KEY_ID, secret: e.AWS_SECRET_ACCESS_KEY, bucket: e.MEDIA_BUCKET };
  const missing = Object.entries({ AWS_ENDPOINT_URL_S3: s.endpoint, AWS_REGION: s.region, AWS_ACCESS_KEY_ID: s.id, AWS_SECRET_ACCESS_KEY: s.secret, MEDIA_BUCKET: s.bucket }).filter(([, v]) => !v).map(([k]) => k);
  return { ...s, missing };
}

export function makeS3Client() {
  const s = mediaSettings();
  if (s.missing.length) return null;
  // Neon needs path style addresses. WHEN_REQUIRED keeps checksums out of signed upload links, which browsers cannot add.
  const client = new S3Client({
    endpoint: s.endpoint, region: s.region, forcePathStyle: true,
    credentials: { accessKeyId: s.id!, secretAccessKey: s.secret! },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket: s.bucket! };
}

/** The storage from the environment, or null when it is not set up. */
export function s3Storage(): MediaStorage | null {
  const made = makeS3Client();
  if (!made) return null;
  const { client, bucket } = made;
  return {
    uploadUrl: (key, type) => getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: type }), { expiresIn: UPLOAD_SECONDS }),
    readUrl: (key, { type, download }) => getSignedUrl(client, new GetObjectCommand({
      Bucket: bucket, Key: key, ResponseContentType: type,
      ResponseContentDisposition: download ? `attachment; filename="${download.replace(/["\\\r\n]/g, '')}"` : 'inline',
      ResponseCacheControl: 'private, max-age=3600',
    }), { expiresIn: READ_SECONDS }),
    async size(key) {
      try { const h = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key })); return h.ContentLength ?? 0; } catch (e) {
        const code = (e as { name?: string; $metadata?: { httpStatusCode?: number } });
        if (code.name === 'NotFound' || code.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async remove(key) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); },
  };
}

/**
 * Files on this machine's disk, for a developer without a bucket: start the server with LOCAL_MEDIA=1. The "signed
 * links" are plain paths on this server (see /api/dev-media in app.ts). Never used unless asked for.
 */
export function localStorageOnDisk(dir = resolve('.data', 'media')) {
  const root = resolve(dir);
  /** The file path for a key, or null when the key would leave the folder. */
  const pathOf = (key: string) => { const p = resolve(join(root, key)); return p.startsWith(root + sep) ? p : null; };
  const storage: MediaStorage = {
    uploadUrl: async (key) => `/api/dev-media/${key}`,
    readUrl: async (key) => `/api/dev-media/${key}`,
    async size(key) { const p = pathOf(key); try { return p ? (await stat(p)).size : null; } catch { return null; } },
    async remove(key) { const p = pathOf(key); if (p) await rm(p, { force: true }); },
  };
  return { storage, pathOf, ensureDir: (p: string) => mkdir(dirname(p), { recursive: true }) };
}
