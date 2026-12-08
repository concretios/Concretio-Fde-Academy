import { allAssignments, allExercises, allLessons, conceptMap, modules, resources } from '../content';
import { href } from './router';
import type { Role } from './auth';

export type ResultKind = 'Page' | 'Course' | 'Lesson' | 'Concept' | 'Exercise' | 'Assignment' | 'Resource' | 'Module';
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
export function loadCourseIndex(force = false): Promise<void> {
  if (!force && Date.now() - courseAt < 60_000) return Promise.resolve();
  loading ??= fetch('/api/search/courses', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : { courses: [] }))
    .then((j) => {
      const e: Entry[] = [];
      for (const c of (j.courses ?? []) as SearchCourse[]) {
        const draft = c.status === 'draft' ? ' (draft)' : '';
        e.push({ id: 'course-' + c.slug, kind: 'Course', title: c.title, sub: `${c.lessons.length} lesson${c.lessons.length === 1 ? '' : 's'}${draft}`, text: (c.summary + ' ' + c.lessons.map((l) => l.title).join(' ')).toLowerCase(), go: href('courses', c.slug) });
        for (const l of c.lessons) e.push({ id: `cl-${c.slug}-${l.id}`, kind: 'Lesson', title: l.title, sub: c.title.split(':')[0]!.trim() + draft, text: l.text.toLowerCase(), go: href('courses', c.slug, 'lesson', l.id) });
      }
      courseEntries = e; courseAt = Date.now();
    })
    .catch(() => { /* search still works on the FDE content */ })
    .finally(() => { loading = null; });
  return loading;
}
/** After signing out or switching account, forget what the last person could open. */
export function clearCourseIndex() { courseEntries = []; courseAt = 0; }

export const PAGES: [string, string, string][] = [
  ['', 'Home', 'Your home: your courses, or your team or admin dashboard'],
  ['courses', 'My learning', 'Every course open to you, with your progress'],
  ['profile', 'My profile', 'Your role, manager and courses'],
  ['start', 'Start here', 'Pick your level and see how the academy works'],
  ['fde', 'FDE overview', 'FDE Program: progress, next step and achievements'],
  ['journey', 'Journey', 'Your step by step tree: done, next and still to do'],
  ['setup', 'My plan and answers', 'Change your level, goal and weekly time'],
  ['wall', 'Program wall', 'Who is moving through the Salesforce FDE program and what they have finished'],
  ['salesforce', 'Salesforce FDE program', 'Levels, courses, superbadges and exams for the Salesforce FDE path'],
  ['tiers', 'Career tiers', 'The four FDE tiers: outcome, hours, gates and what the academy covers (draft)'],
  ['path', 'Learning path', 'All modules and their order'],
  ['playground', 'Playground', 'Hands-on exercises'],
  ['knowledge', 'Knowledge check', 'Quizzes and scores'],
  ['assignments', 'Assignments', 'Practical challenges'],
  ['resources', 'Resources', 'Curated free resources'],
  ['glossary', 'Glossary', 'Every term in plain language'],
  ['final', 'Final assessment', 'Theory exam and practical tasks'],
  ['progress', 'My progress', 'Skills, scores and history'],
];

// Pages for managers and admins, in the order they matter to them.
const STAFF_PAGES: [string, string, string, Role[]][] = [
  ['insights', 'Insights', 'Your insights, your team or the whole organisation', ['admin', 'manager']],
  ['users', 'Members and roles', 'Members, roles, invites, teams, unlock and reset links', ['admin']],
  ['team', 'Teams', 'Every team: who needs attention and progress by course', ['admin']],
  ['groups', 'Groups', 'Departments, projects or cohorts across managers, to assign courses at once', ['admin']],
  ['due', 'Due dates', 'Set when a course should be finished, with reminders', ['admin', 'manager']],
  ['build', 'Course builder', 'Create, edit, publish and archive courses', ['admin']],
  ['certificates', 'Certificates', 'Every certificate issued, with revoke', ['admin']],
  ['activity', 'Activity log', 'Who changed what', ['admin']],
  ['admin', 'FDE detail', 'FDE Program progress, module by module', ['admin', 'manager']],
];

/** The Jump to list: Home, then the pages of this role, then everyone's own learning pages. */
export function pagesFor(role: Role): [string, string, string][] {
  const home: [string, string, string] = ['', 'Home', role === 'admin' ? 'Admin dashboard: what needs action and recent changes' : role === 'manager' ? 'Team dashboard: who needs attention' : 'Your courses and what to do next'];
  const staff = STAFF_PAGES.filter(([, , , r]) => r.includes(role)).map(([k, t, s]) => [k, t, s] as [string, string, string]);
  const own = PAGES.slice(1).filter(([k]) => role === 'learner' || k !== 'insights');
  return [home, ...staff, ...own];
}

export function buildIndex(): Entry[] {
  if (index) return index;
  const e: Entry[] = [];
  for (const [k, title, sub] of PAGES) e.push({ id: 'page-' + k, kind: 'Page', title, sub, text: (title + ' ' + sub).toLowerCase(), go: k ? href(k) : '#/' });
  for (const [k, title, sub, roles] of STAFF_PAGES) e.push({ id: 'staff-' + k, kind: 'Page', title, sub, text: (title + ' ' + sub).toLowerCase(), go: href(k), roles });
  for (const m of modules) e.push({ id: m.id, kind: 'Module', title: `Module ${m.number}: ${m.title}`, sub: m.tagline, text: bodyOf([m.tagline, m.outcomes, m.skills]), go: href('path') });
  for (const { lesson, module } of allLessons)
    e.push({ id: lesson.id, kind: 'Lesson', title: lesson.title, sub: `Module ${module.number}, ${lesson.minutes} min`, text: bodyOf([lesson.objectives, lesson.blocks]), go: href('lesson', lesson.id) });
  for (const c of Object.values(conceptMap))
    e.push({ id: 'c-' + c.id, kind: 'Concept', title: c.name, sub: strip(c.what).slice(0, 90), text: bodyOf(c), concept: c.id });
  for (const { exercise, module } of allExercises)
    e.push({ id: exercise.id, kind: 'Exercise', title: exercise.title, sub: `Module ${module.number}, ${exercise.category}`, text: bodyOf(exercise.prompt), go: href('playground', exercise.id) });
  for (const { assignment, module } of allAssignments)
    e.push({ id: assignment.id, kind: 'Assignment', title: assignment.title, sub: `Module ${module.number}`, text: bodyOf([assignment.brief, assignment.steps]), go: href('assignments', assignment.id) });
  for (const r of resources) e.push({ id: r.id, kind: 'Resource', title: r.title, sub: `${r.type}, ${r.minutes} min`, text: bodyOf(r.learn), go: href('resources') });
  index = e;
  return e;
}

const KIND_WEIGHT: Record<ResultKind, number> = { Page: 6, Course: 5, Module: 5, Lesson: 4, Concept: 4, Exercise: 2, Assignment: 2, Resource: 1 };

export function search(query: string, role: Role = 'learner', limit = 14): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { e: Entry; s: number }[] = [];
  for (const e of [...buildIndex(), ...courseEntries]) {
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
