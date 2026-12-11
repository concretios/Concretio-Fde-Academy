// Course due dates. A due date is a calendar day (YYYY-MM-DD) for one person and one course. Setting a date for a
// team or for everyone stores one row per person at that moment; people who join later get no date until one is set.
// Days are compared in UTC, so "today" is the same for the server's reminders and for every screen.

export interface DueRecord {
  userId: string;
  courseId: string;
  /** The last day to finish, YYYY-MM-DD. */
  due: string;
  setBy: string | null;
  setAt: number;
  /** Reminders already sent for this date: d7, d1, over. A new date starts an empty list. */
  reminded: string[];
}

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const toUtc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Whole days from today to the due day: 0 is today, negative is overdue. */
export const daysLeft = (due: string, today: string) => Math.round((toUtc(due) - toUtc(today)) / 86_400_000);

/** The reminder that belongs to this day, or null when none is due yet. */
export type Stage = 'd7' | 'd1' | 'over';
export function stageOf(due: string, today: string): Stage | null {
  const d = daysLeft(due, today);
  if (d < 0) return 'over';
  if (d <= 1) return 'd1';
  if (d <= 7) return 'd7';
  return null;
}

/** How a due date reads on a card. */
export function dueLabel(due: string, today: string): { text: string; tone: 'bad' | 'warn' | 'info' } {
  const d = daysLeft(due, today);
  if (d < 0) return { text: `Overdue by ${-d} day${d === -1 ? '' : 's'}`, tone: 'bad' };
  if (d === 0) return { text: 'Due today', tone: 'warn' };
  if (d === 1) return { text: 'Due tomorrow', tone: 'warn' };
  if (d <= 7) return { text: `Due in ${d} days`, tone: 'warn' };
  return { text: `Due ${new Date(toUtc(due)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`, tone: 'info' };
}

/** Long form for emails and notes: 12 January 2027. */
export const longDay = (due: string) => new Date(toUtc(due)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Problem with a date someone wants to set, or null. Today is allowed; the past and more than 2 years ahead are not. */
export function dueProblem(due: unknown, today: string): string | null {
  if (typeof due !== 'string' || !DAY_RE.test(due) || Number.isNaN(toUtc(due)) || new Date(toUtc(due)).toISOString().slice(0, 10) !== due) return 'Pick a date';
  const d = daysLeft(due, today);
  if (d < 0) return 'The due date cannot be in the past';
  if (d > 731) return 'Pick a date within the next 2 years';
  return null;
}
