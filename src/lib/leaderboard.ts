// Who has done how much, for the admin and manager leaderboard. A pure function of the people `summarize` builds,
// so the leaderboard agrees with the other dashboards. Ranked by courses completed, then lessons done.
import type { CourseCard, Person } from './people';

export interface LeaderRow {
  id: string; name: string; email: string;
  completed: number; // courses at 100%
  lessonsDone: number; // per course, ticked lessons capped at the course's lessons
  quizzesPassed: number; // courses whose final quiz is passed
  avg: number; // average progress over the courses the person started, 0 to 100
  rank: number; // competition ranking: ties share a rank and the next rank skips (1, 2, 2, 4)
}

export function rankPeople(people: Person[], courses: CourseCard[]): LeaderRow[] {
  const rows = people.filter((p) => !p.disabled).map((p) => {
    let completed = 0, lessonsDone = 0, quizzesPassed = 0;
    for (const c of courses) {
      if ((p.course[c.id]?.pct ?? 0) >= 100) completed++;
      lessonsDone += Math.min(Object.keys(p.p.courses[c.id]?.lessons ?? {}).length, c.lessons ?? 0);
      if (p.p.courses[c.id]?.quiz?.passed) quizzesPassed++;
    }
    return { id: p.id, name: p.name, email: p.email, completed, lessonsDone, quizzesPassed, avg: p.avg, rank: 0 };
  });
  rows.sort((a, b) => b.completed - a.completed || b.lessonsDone - a.lessonsDone || a.name.localeCompare(b.name));
  for (const r of rows) r.rank = 1 + rows.filter((o) => o.completed > r.completed || (o.completed === r.completed && o.lessonsDone > r.lessonsDone)).length;
  return rows;
}
