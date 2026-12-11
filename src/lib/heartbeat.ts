// Time spent on lessons. While a lesson page is open and the tab is visible, seconds are counted and sent to the
// server every 30 seconds. When the tab is hidden, counting stops at once and what was counted is sent; nothing
// is counted or sent again until the tab is visible. Only for signed-in people; never sent with the page closed.
import { HEARTBEAT_MS } from '../../shared/insights';
import { parseHash } from './router';

type Spot = { course: string; lesson: string };
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;
let spot: Spot | null = null;
let since = 0; // when counting for this spot started (ms), 0 when not counting
let pending = 0; // seconds counted and not sent yet
const slugToId = new Map<string, string>();

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const visible = () => document.visibilityState === 'visible';
const every = () => { let v = 0; try { v = Number(localStorage.getItem('cca-beat-ms')); } catch { /* storage blocked */ } return v >= 1000 ? v : HEARTBEAT_MS; }; // a shorter beat for tests

/** Which lesson the page shows: a course lesson (#/courses/<slug>/lesson/<id>). */
function where(): Spot | null {
  const [a, b, c, d] = parseHash();
  if (a === 'courses' && b && c === 'lesson' && d) { const id = slugToId.get(b); return id ? { course: id, lesson: d } : null; }
  return null;
}

function take() {
  if (since) { pending += Math.round((Date.now() - since) / 1000); since = Date.now(); }
}

function send(final = false) {
  take();
  const s = spot, secs = Math.min(pending, 120);
  pending = 0;
  if (!s || secs < 1) return;
  const body = JSON.stringify({ events: [{ course: s.course, lesson: s.lesson, seconds: secs, day: localDay() }] });
  // keepalive lets the last beat leave while the tab is being hidden or closed.
  void fetch('/api/events', { method: 'POST', credentials: 'same-origin', keepalive: final, headers: { 'Content-Type': 'application/json' }, body }).catch(() => undefined);
}

function start() {
  if (timer || !spot || !visible()) return;
  since = Date.now();
  timer = setInterval(() => send(), every());
}
function stop() {
  if (timer) { clearInterval(timer); timer = null; }
  send(true);
  since = 0;
}

function onRoute() {
  const next = where();
  if (next?.course === spot?.course && next?.lesson === spot?.lesson) return;
  stop(); // sends the time of the lesson being left
  spot = next;
  start();
}

/** Starts counting for a signed-in person. Safe to call more than once. */
export function startHeartbeat() {
  if (running) return;
  running = true;
  // Course links use slugs; events store course ids.
  void fetch('/api/courses', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    for (const c of (j?.courses ?? []) as { id: string; slug: string }[]) slugToId.set(c.slug, c.id);
    onRoute();
  }).catch(() => undefined);
  window.addEventListener('hashchange', onRoute);
  document.addEventListener('visibilitychange', () => (visible() ? start() : stop()));
  window.addEventListener('pagehide', stop);
  onRoute();
}

/** For the browser test: whether seconds are being counted right now. */
export const heartbeatState = () => ({ counting: !!timer, spot, pending });
(window as unknown as { __heartbeat?: typeof heartbeatState }).__heartbeat = heartbeatState;
