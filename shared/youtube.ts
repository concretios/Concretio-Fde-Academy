// YouTube videos on lessons. Admins paste any normal YouTube link (an unlisted video works: the link is what makes it
// watchable); it is kept as one short form, https://youtu.be/<id> with ?t=<seconds> when it starts later.

export interface YouTubeRef { id: string; start: number }

const ID = /^[\w-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);

/** "90", "90s", "1m30s", "1h2m3s" to seconds; anything else is 0. */
function seconds(v: string | null): number {
  if (!v) return 0;
  if (/^\d+$/.test(v)) return Math.min(Number(v), 86_400);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v);
  if (!m || !v) return 0;
  return Math.min(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0), 86_400);
}

/** The video in a YouTube link, or null when it is not a link to one video. */
export function parseYouTube(raw: string): YouTubeRef | null {
  const text = raw.trim();
  if (!text) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  let id: string | null = null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (host.endsWith('youtu.be')) id = parts[0] ?? null;
  else if (parts[0] === 'watch') id = u.searchParams.get('v');
  else if (['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  if (!id || !ID.test(id)) return null;
  return { id, start: seconds(u.searchParams.get('t') ?? u.searchParams.get('start')) };
}

/** The one stored form of a lesson's video link. */
export const youTubeLink = (v: YouTubeRef) => `https://youtu.be/${v.id}${v.start ? `?t=${v.start}` : ''}`;

/**
 * The player address. youtube-nocookie.com keeps YouTube from setting tracking cookies until the video plays; rel=0
 * keeps suggested videos to the same channel. Autoplay is on because the player only loads after a click.
 */
export const youTubeEmbed = (v: YouTubeRef, autoplay = true) =>
  `https://www.youtube-nocookie.com/embed/${v.id}?rel=0&modestbranding=1&playsinline=1${autoplay ? '&autoplay=1' : ''}${v.start ? `&start=${v.start}` : ''}`;

export const youTubeThumb = (v: YouTubeRef) => `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;

export const YOUTUBE_HELP = 'Paste a YouTube link, for example https://youtu.be/abc123XYZ_0 or a youtube.com/watch link. Unlisted videos work; private ones do not play for learners.';
