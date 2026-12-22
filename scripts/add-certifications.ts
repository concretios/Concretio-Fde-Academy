// Adds the Anthropic certification steps to the Claude AI FDE course that is already in the database, without touching anything else.
//   npx tsx scripts/add-certifications.ts            show what would be added (changes nothing)
//   npx tsx scripts/add-certifications.ts --apply    add it (saves a backup of the course first)
//   --slug <slug>                                    another course, default claude-ai-fde
// Safe to run twice: a step that is already in the course (same id) is skipped. Existing steps, quizzes, the final
// assessment, the reviewer, cover and access are not changed, so edits made in the course builder are kept.
// Uses the same storage as the server (DATABASE_URL, else .data/db.json).
import '../server/env.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { publishProblem, validateCourseInput } from '../shared/courses.js';
import { withCertifications } from '../server/certifications.js';
import { CLAUDE_SLUG } from '../server/programCourses.js';
import { getStore } from '../server/store.js';

const apply = process.argv.includes('--apply');
const at = process.argv.indexOf('--slug');
const slug = at >= 0 ? process.argv[at + 1] : CLAUDE_SLUG;
const store = await getStore();
const course = await store.getCourseBySlug(slug);
if (!course?.body) { console.error(`No course with the slug "${slug}" here.`); process.exit(1); }

const { lessons, added } = withCertifications(course.body.lessons);
if (!added.length) { console.log(`${slug}: the certification steps are already there (${course.body.lessons.length} steps). Nothing to do.`); process.exit(0); }
const next = { ...course, body: { ...course.body, lessons }, updatedAt: Date.now() };
let n = 0;
const v = validateCourseInput({ title: next.title, summary: next.summary, body: next.body }, () => `x${++n}`);
if (!v.ok) { console.error(`${slug}: the result is not valid: ${v.error}`); process.exit(1); }
const was = course.status === 'published' ? null : publishProblem(course);
console.log(`${slug}: ${course.body.lessons.length} steps now, ${lessons.length} after. Adding ${added.length}:`);
for (const id of added) { const i = lessons.findIndex((l) => l.id === id); console.log(`  ${String(i + 1).padStart(3)}  ${id.padEnd(40)} ${lessons[i].section ?? ''}`); }
if (was) console.log(`Note: the course is ${course.status} (${was}).`);
if (!apply) { console.log('Dry run. Add --apply to save it.'); process.exit(0); }

mkdirSync('.data/backups', { recursive: true });
const file = `.data/backups/${slug}-before-certifications-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
writeFileSync(file, JSON.stringify(course, null, 2));
await store.putCourse(next);
console.log(`Saved. Backup of the course as it was: ${file}`);
process.exit(0);
