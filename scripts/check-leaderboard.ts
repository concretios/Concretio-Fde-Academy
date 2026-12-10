// The leaderboard ranking (src/lib/leaderboard.ts). Run: npm run test:leaderboard
import assert from 'node:assert/strict';
import { sanitize } from '../shared/progress';
import { rankPeople } from '../src/lib/leaderboard';
import { summarize, type CohortRow, type CourseCard } from '../src/lib/people';

const course = (id: string, lessons: number): CourseCard => ({ id, slug: id, title: id, summary: '', status: 'published', lessons, questions: 0, updatedAt: 0, publishedAt: 0 });
const c1 = course('c1', 2);
const empty = course('c0', 0); // a course with no lessons can never be completed

const ticks = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`l${i}`, 1]));
const row = (id: string, name: string, lessons: number | null, extra: Partial<CohortRow> = {}, quizPassed = false): CohortRow => ({
  id, name, email: `${id}@x.io`, joined: 0, updatedAt: 0,
  data: lessons === null ? null : sanitize({ courses: { c1: { lessons: ticks(lessons), quiz: quizPassed ? { best: 1, total: 1, passed: true, at: 1, attempts: 1 } : null }, c0: { lessons: ticks(lessons), quiz: null } } }),
  ...extra,
});
const rank = (rows: CohortRow[], courses = [c1, empty]) => rankPeople(summarize(rows, courses), courses);

// order, ranks and counts
const r = rank([row('c', 'Cy', null), row('b', 'Bea', 1), row('a', 'Ann', 2, {}, true)]);
assert.deepEqual(r.map((x) => x.id), ['a', 'b', 'c']);
assert.deepEqual(r.map((x) => x.rank), [1, 2, 3]);
assert.equal(r[0]!.completed, 1);
assert.equal(r[0]!.lessonsDone, 2);
assert.equal(r[0]!.quizzesPassed, 1);
assert.equal(r[1]!.lessonsDone, 1);
assert.equal(r[1]!.completed, 0);
assert.deepEqual([r[2]!.completed, r[2]!.lessonsDone, r[2]!.quizzesPassed, r[2]!.avg], [0, 0, 0, 0]);

// ties share a rank and the next rank skips; ties are listed by name
const t = rank([row('d', 'Dee', 1), row('b', 'Bea', 2), row('a', 'Ann', 2), row('e', 'Eve', 0)]);
assert.deepEqual(t.map((x) => x.id), ['a', 'b', 'd', 'e']);
assert.deepEqual(t.map((x) => x.rank), [1, 1, 3, 4]);

// disabled accounts are not ranked
assert.deepEqual(rank([row('a', 'Ann', 2), row('x', 'Xan', 2, { disabled: true })]).map((x) => x.id), ['a']);

// lessonsDone never exceeds the course's lessons; an empty course never counts as completed
const capped = rank([row('a', 'Ann', 3)])[0]!;
assert.equal(capped.lessonsDone, 2);
assert.equal(capped.completed, 1);
assert.equal(rank([row('a', 'Ann', 3)], [empty])[0]!.completed, 0);

// nobody and no courses
assert.deepEqual(rank([]), []);
assert.equal(rank([row('a', 'Ann', 1)], [])[0]!.completed, 0);

console.log('leaderboard: ok');
