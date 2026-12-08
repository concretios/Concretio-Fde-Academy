// One-time check and setup of lesson media storage (Neon Object Storage, or any S3 compatible store).
//
//   npm run media:setup
//
// 1. Checks the five settings are there (see .env.example, "Lesson media").
// 2. Checks the bucket exists, and creates it (private) when it does not.
// 3. Sets the bucket's CORS rules so browsers can upload from the app: APP_URL, http://localhost:5173 and any
//    origin in MEDIA_CORS_ORIGINS (comma separated). Run it again after the app moves to a new address.
// 4. Uploads a tiny test file with a signed link, as the browser does, reads it back and deletes it.
import '../server/env.js';
import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { makeS3Client, mediaSettings, s3Storage } from '../server/media.js';

const say = (ok: boolean, text: string) => console.log(`${ok ? 'OK  ' : 'FAIL'}  ${text}`);
const s = mediaSettings();
if (s.missing.length) {
  say(false, `Missing settings: ${s.missing.join(', ')}. Add them to .env (local) or to the server secrets, then run this again.`);
  process.exit(1);
}
say(true, `Settings found. Endpoint ${s.endpoint}, region ${s.region}, bucket ${s.bucket}.`);
const { client, bucket } = makeS3Client()!;

try {
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
  say(true, `Bucket ${bucket} exists.`);
} catch (e) {
  const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  if (status !== 404) { say(false, `Cannot reach the bucket (${status ?? (e as Error).message}). Check the endpoint, region and credential; the credential needs storage:read and storage:write.`); process.exit(1); }
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  say(true, `Bucket ${bucket} did not exist, so it was created (private).`);
}

const origins = [...new Set([process.env.APP_URL, 'http://localhost:5173', ...(process.env.MEDIA_CORS_ORIGINS ?? '').split(',')]
  .map((o) => (o ?? '').trim().replace(/\/$/, '')).filter(Boolean))];
await client.send(new PutBucketCorsCommand({
  Bucket: bucket,
  CORSConfiguration: { CORSRules: [{ AllowedOrigins: origins, AllowedMethods: ['GET', 'PUT', 'HEAD'], AllowedHeaders: ['*'], ExposeHeaders: ['ETag', 'Content-Length', 'Content-Range'], MaxAgeSeconds: 3600 }] },
}));
say(true, `Uploads allowed from: ${origins.join(', ')}.`);

const storage = s3Storage()!;
const key = `setup-check/${Date.now()}.txt`;
const body = 'Concretio Academy storage check';
const put = await fetch(await storage.uploadUrl(key, 'text/plain'), { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body });
say(put.ok, put.ok ? 'A signed upload link works.' : `A signed upload was refused (${put.status}): ${(await put.text()).slice(0, 200)}`);
if (!put.ok) process.exit(1);
const size = await storage.size(key);
say(size === body.length, `The file arrived (${size} bytes).`);
const got = await fetch(await storage.readUrl(key, { type: 'text/plain' }));
const text = got.ok ? await got.text() : '';
say(text === body, got.ok ? 'A signed read link works.' : `A signed read was refused (${got.status}).`);
const part = await fetch(await storage.readUrl(key, { type: 'text/plain' }), { headers: { Range: 'bytes=0-7' } });
say(part.status === 206, part.status === 206 ? 'Range reads work, so videos can seek.' : `Range read answered ${part.status}; videos may not seek.`);
await storage.remove(key);
say((await storage.size(key)) === null, 'The test file was deleted.');
console.log('\nLesson media is ready. Restart the app so it picks up the settings.');
