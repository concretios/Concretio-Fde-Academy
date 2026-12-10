// Salesforce FDE program milestones: what a learner has earned and when. Used by the app (celebrations, badges,
// certificates, journey checkpoints) and by the server (the program wall), so both always agree.
// Pure functions of the saved progress. "at" is the time of the last tick that completed the milestone.

import type { ProgressData, SfLevel } from './progress';
import { SF_LEVELS, sfItems, type SfItem } from './sfProgram.js';

export interface MilestoneDef {
  id: string;
  title: string;
  desc: string;
  kind: 'level' | 'badge' | 'module' | 'final' | 'course';
  level?: SfLevel;
  /** Certificate page this milestone unlocks (a level id, or "final"). Badges have none. */
  cert?: string;
  /** Required item ids that must all be done (for a level: every required item of that level). */
  ids: string[];
}

const requiredOf = (level: SfLevel): SfItem[] => {
  const l = SF_LEVELS.find((x) => x.id === level);
  const uniq = new Map<string, SfItem>();
  for (const i of l ? sfItems(l) : []) if (i.status === 'Required' && !uniq.has(i.id)) uniq.set(i.id, i);
  return [...uniq.values()];
};

const exams = SF_LEVELS.flatMap((l) => sfItems(l)).filter((i) => i.kind === 'Exam').map((i) => i.id);

export const MILESTONES: MilestoneDef[] = [
  { id: 'champion', title: 'Agentblazer Champion', desc: 'Finished the Champion trail', kind: 'badge', ids: ['sf-a1'] },
  { id: 'innovator', title: 'Agentblazer Innovator', desc: 'Finished the Innovator trail', kind: 'badge', ids: ['sf-a2'] },
  { id: 'vibes', title: 'Vibe coder', desc: 'Finished Agentforce Vibes', kind: 'badge', ids: ['sf-vibes'] },
  { id: 'partner', title: 'Partner ready', desc: 'Finished an Implementation Ready course', kind: 'badge', ids: ['sf-a6'] },
  { id: 'legend', title: 'Legend', desc: 'Passed the Agentforce Specialist exam', kind: 'badge', ids: ['sf-a8'] },
  { id: 'associate', title: 'FDE Associate complete', desc: 'Every required Salesforce item in the Associate level', kind: 'level', level: 'associate', cert: 'associate', ids: requiredOf('associate').map((i) => i.id) },
  { id: 'fde', title: 'FDE complete', desc: 'Every required Salesforce item in the FDE level', kind: 'level', level: 'fde', cert: 'fde', ids: requiredOf('fde').map((i) => i.id) },
  { id: 'senior', title: 'Senior FDE complete', desc: 'Every required Salesforce item in the Senior FDE level', kind: 'level', level: 'senior', cert: 'senior', ids: requiredOf('senior').map((i) => i.id) },
];

export interface Earned { def: MilestoneDef; at: number }

/** When a milestone was completed: the latest tick among its items, or 0 if not complete. */
export function milestoneAt(p: Pick<ProgressData, 'sf'>, def: MilestoneDef): number {
  if (!def.ids.length) return 0;
  let at = 0;
  for (const id of def.ids) {
    const s = p.sf?.[id];
    if (!s?.done) return 0;
    at = Math.max(at, s.u || 1);
  }
  return at;
}

/** Everything earned so far, plus "first exam" which depends on any exam, not a fixed item. */
export function earnedMilestones(p: Pick<ProgressData, 'sf'>): Earned[] {
  const out: Earned[] = MILESTONES.map((def) => ({ def, at: milestoneAt(p, def) })).filter((e) => e.at > 0);
  const examAts = exams.map((id) => (p.sf?.[id]?.done ? p.sf[id].u || 1 : 0)).filter((t) => t > 0);
  if (examAts.length) out.push({ def: { id: 'exam', title: 'Exam passed', desc: 'Passed a Salesforce or Claude exam', kind: 'badge', ids: [] }, at: Math.min(...examAts) });
  return out.sort((a, b) => a.at - b.at);
}

/** The Day 1 proof assignment: the first real use of Claude Code on the learner's own machine. */
export const DAY1_ASSIGNMENT = 'm2-a1';

/** Every badge a learner can still earn, earned or not, for the badge shelf. */
export const ALL_BADGES: Pick<MilestoneDef, 'id' | 'title' | 'desc' | 'kind' | 'level' | 'cert'>[] = [
  ...MILESTONES,
  { id: 'exam', title: 'Exam passed', desc: 'Passed a Salesforce or Claude exam', kind: 'badge' },
];

export const levelMilestone = (level: SfLevel): MilestoneDef => MILESTONES.find((m) => m.level === level)!;

/** Highest level the learner has fully completed, or null. */
export function reachedLevel(p: Pick<ProgressData, 'sf'>): SfLevel | null {
  let top: SfLevel | null = null;
  for (const l of ['associate', 'fde', 'senior'] as SfLevel[]) if (milestoneAt(p, levelMilestone(l))) top = l;
  return top;
}

/** Share of the required items of a level that are done, 0 to 100. */
export function levelPct(p: Pick<ProgressData, 'sf'>, level: SfLevel): number {
  const ids = levelMilestone(level).ids;
  return ids.length ? Math.round((ids.filter((id) => p.sf?.[id]?.done).length / ids.length) * 100) : 0;
}

/** Milestones that are in `after` but not in `before`, used to decide when to celebrate. */
export function newMilestones(before: Pick<ProgressData, 'sf'>, after: Pick<ProgressData, 'sf'>): Earned[] {
  const had = new Set(earnedMilestones(before).map((e) => e.def.id));
  return earnedMilestones(after).filter((e) => !had.has(e.def.id));
}
