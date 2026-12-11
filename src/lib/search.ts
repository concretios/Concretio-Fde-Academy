import { conceptMap } from '../content';
import { href } from './router';
import type { Role } from './auth';

export type ResultKind = 'Page' | 'Course' | 'Lesson' | 'Concept';
export interface Entry {
  id: string; kind: ResultKind; title: string; sub: string;
  text: string; // lowercase searchable body
  go?: string; // hash href
  concept?: string; // concept id to open in the drawer
  roles?: Role[]; // only these roles find it (pages of other roles are refused anyway)
}

const strip = (s: string) => s.replace(/\*\*|`|\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/\s+/g, ' ');

function collect(v: unknown, out: string[], depth = 0): void {
  if (depth > 6 || v == null) return;
  if (typeof v === 'string') { if (v.length > 2) out.push(strip(v)); return; }
  if (Array.isArray(v)) { for (const x of v) collect(x, out, depth + 1); return; }
  if (typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (k !== 'type' && k !== 'lang' && k !== 'kind' && k !== 'tone') collect(x, out, depth + 1);
}
const bodyOf = (v: unknown) => { const out: string[] = []; collect(v, out); return out.join(' ').toLowerCase(); };

let index: Entry[] | null = null;

/* Courses made by admins come from the server (only the ones this person may open), so they are loaded when the
   search opens and kept for a minute. */
interface SearchCourse { slug: string; title: string; summary: string; status: string; lessons: { id: string; title: string; text: string }[] }
let courseEntries: Entry[] = [];
let courseAt = 0;
let loading: Promise<void> | null = null;
// Reviewing is per course (any member can be given a course to review), so the Reviews page is offered only to people who review something.
let reviewer = false;
export function loadCourseIndex(force = false): Promise<void> {
  if (!force && Date.now() - courseAt < 60_000) return Promise.resolve();
  const who = loading ? Promise.resolve() : fetch('/api/reviews/summary', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => { reviewer = !!j?.reviewer; }).catch(() => undefined);
  loading ??= fetch('/api/search/courses', { credentials: 'same-origin' })
    .then((r) => { if (!r.ok) throw new Error(`search courses ${r.status}`); return r.json(); }) // a failure is not cached: the next open tries again
    .then((j) => {
      const e: Entry[] = [];
      for (const c of (j.courses ?? []) as SearchCourse[]) {
        const draft = c.status === 'draft' ? ' (draft)' : '';
        e.push({ id: 'course-' + c.slug, kind: 'Course', title: c.title, sub: `${c.lessons.length} lesson${c.lessons.length === 1 ? '' : 's'}${draft}`, text: (c.summary + ' ' + c.lessons.map((l) => l.title).join(' ')).toLowerCase(), go: href('courses', c.slug) });
        for (const l of c.lessons) e.push({ id: `cl-${c.slug}-${l.id}`, kind: 'Lesson', title: l.title, sub: c.title.split(':')[0]!.trim() + draft, text: l.text.toLowerCase(), go: href('courses', c.slug, 'lesson', l.id) });
      }
      courseEntries = e; courseAt = Date.now();
    })
    .catch(() => { /* search still finds pages and concepts */ })
    .finally(() => { loading = null; });
  return Promise.all([who, loading]).then(() => undefined);
}
/** After signing out or switching account, forget what the last person could open. */
export function clearCourseIndex() { courseEntries = []; courseAt = 0; reviewer = false; }

export const PAGES: [string, string, string][] = [
  ['', 'Home', 'Your home: your courses, or your team or admin dashboard'],
  ['courses', 'My learning', 'Every course open to you, with your progress'],
  ['profile', 'My profile', 'Your role, manager and courses'],
];

// Pages for managers and admins, in the order they matter to them.
const STAFF_PAGES: [string, string, string, Role[]][] = [
  ['insights', 'Insights', 'Your insights, your team or the whole organisation', ['admin', 'manager']],
  ['users', 'Members and roles', 'Members, roles, teams, unlock and reset links', ['admin']],
  ['team', 'Teams', 'Every team: who needs attention and progress by course', ['admin']],
  ['groups', 'Groups', 'Departments, projects or cohorts across managers, to assign courses at once', ['admin']],
  ['due', 'Due dates', 'Set when a course should be finished, with reminders', ['admin', 'manager']],
  ['build', 'Course builder', 'Create, edit, publish and archive courses', ['admin']],
  ['certificates', 'Certificates', 'Every certificate issued, with revoke', ['admin']],
  ['activity', 'Activity log', 'Who changed what', ['admin']],
];

/** The Jump to list: Home, then the pages of this role, then everyone's own learning pages. */
export function pagesFor(role: Role): [string, string, string][] {
  const home: [string, string, string] = ['', 'Home', role === 'admin' ? 'Admin dashboard: what needs action and recent changes' : role === 'manager' ? 'Team dashboard: who needs attention' : 'Your courses and what to do next'];
  const staff = STAFF_PAGES.filter(([, , , r]) => r.includes(role)).map(([k, t, s]) => [k, t, s] as [string, string, string]);
  const own = PAGES.slice(1).filter(([k]) => role === 'learner' || k !== 'insights');
  const reviews: [string, string, string][] = reviewer ? [['reviews', 'Reviews', 'Hand-ins and final assessments waiting for your review']] : [];
  return [home, ...staff, ...reviews, ...own];
}

export function buildIndex(): Entry[] {
  if (index) return index;
  const e: Entry[] = [];
  for (const [k, title, sub] of PAGES) e.push({ id: 'page-' + k, kind: 'Page', title, sub, text: (title + ' ' + sub).toLowerCase(), go: k ? href(k) : '#/' });
  for (const [k, title, sub, roles] of STAFF_PAGES) e.push({ id: 'staff-' + k, kind: 'Page', title, sub, text: (title + ' ' + sub).toLowerCase(), go: href(k), roles });
  for (const c of Object.values(conceptMap))
    e.push({ id: 'c-' + c.id, kind: 'Concept', title: c.name, sub: strip(c.what).slice(0, 90), text: bodyOf(c), concept: c.id });
  index = e;
  return e;
}

const KIND_WEIGHT: Record<ResultKind, number> = { Page: 6, Course: 5, Lesson: 4, Concept: 4 };

export function search(query: string, role: Role = 'learner', limit = 14): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { e: Entry; s: number }[] = [];
  const reviewsPage: Entry[] = reviewer ? [{ id: 'page-reviews', kind: 'Page', title: 'Reviews', sub: 'Hand-ins and final assessments waiting for your review', text: 'reviews review hand-ins hand in final assessments waiting for your review', go: href('reviews') }] : [];
  for (const e of [...buildIndex(), ...reviewsPage, ...courseEntries]) {
    if (e.roles && !e.roles.includes(role)) continue;
    const t = e.title.toLowerCase();
    let s = 0, miss = false;
    for (const w of words) {
      if (t.startsWith(w)) s += 100;
      else if (t.split(/[\s:,-]+/).some((x) => x.startsWith(w))) s += 70;
      else if (t.includes(w)) s += 50;
      else if (e.sub.toLowerCase().includes(w)) s += 25;
      else if (e.text.includes(w)) s += 8;
      else { miss = true; break; }
    }
    if (!miss) scored.push({ e, s: s + KIND_WEIGHT[e.kind] });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e);
}
