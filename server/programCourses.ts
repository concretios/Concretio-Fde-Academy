// The two FDE programs as ordinary courses: the Claude AI FDE program (built from the nine academy modules) and the
// Concretio Salesforce FDE program (one course per level: Associate, FDE and Senior FDE). They are normal admin-made courses: an admin can edit them
// in the course builder, pick the reviewer and change the final assessment. Run through scripts/seed-fde-courses.ts.
//
// Lessons come from src/content (the same text learners read in the FDE Program). Rich blocks that only work in the
// old program page (click-through diagrams, drag exercises) become plain text here: lists, tables and worked answers.
import { fmtHours, SF_LEVELS, sfMinutes, type SfItem, type SfLevelInfo } from '../shared/sfProgram.js';
import type { SfLevel } from '../shared/progress.js';
import { PROGRAM_SLUGS, SALESFORCE_SLUGS, type CourseLesson, type CourseQuestion, type FinalAssessment } from '../shared/courses.js';
import { parseYouTube } from '../shared/youtube.js';
import { final as claudeFinal } from '../src/content/final.js';
import { finalSalesforce } from '../src/content/finalSalesforce.js';
import { guideLessons, SF_BRIEFS, stage1Lesson } from './programGuide.js';
import * as m1 from '../src/content/modules/m1.js';
import * as m2 from '../src/content/modules/m2.js';
import * as m3 from '../src/content/modules/m3.js';
import * as m4 from '../src/content/modules/m4.js';
import * as m5 from '../src/content/modules/m5.js';
import * as m6 from '../src/content/modules/m6.js';
import * as m7 from '../src/content/modules/m7.js';
import * as m8 from '../src/content/modules/m8.js';
import * as m9 from '../src/content/modules/m9.js';
import { withCertifications } from './certifications.js';
import type { Assignment, Block, Concept, Exercise, Lesson, Module, Question } from '../src/content/types.js';

export const CLAUDE_SLUG = PROGRAM_SLUGS.claude;
/** The first version of the Salesforce program was one course with all three levels. It is retired, never deleted. */
export const SALESFORCE_LEGACY_SLUG = PROGRAM_SLUGS.salesforce;

export interface ProgramCourse {
  slug: string; title: string; summary: string;
  body: { lessons: CourseLesson[]; quiz: CourseQuestion[]; passMark: number; final: FinalAssessment };
}

const files = [m1, m2, m3, m4, m5, m6, m7, m8, m9] as { module: Module; concepts?: Concept[] }[];
const modules = files.map((f) => f.module).sort((a, b) => a.number - b.number);
const concepts = new Map<string, Concept>();
for (const f of files) for (const c of f.concepts ?? []) concepts.set(c.id, c);

/** Click to learn terms ([[id|label]]) become their label; the plain text is what a course lesson can show. */
const plain = (s: string) => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, id: string, label?: string) => label ?? concepts.get(id.trim())?.name ?? id);
const oneLine = (s: string) => plain(s).replace(/\s*\n\s*/g, ' ').trim();
const cell = (s: string) => oneLine(s).replace(/\|/g, '\\|');
const bullets = (list: string[]) => list.map((x) => `- ${oneLine(x)}`).join('\n');
const numbered = (list: string[]) => list.map((x, i) => `${i + 1}. ${oneLine(x)}`).join('\n');
const fence = (code: string, lang = '') => '```' + lang + '\n' + code.replace(/\n+$/, '') + '\n```';
const TONE = { info: 'Note', warn: 'Watch out', tip: 'Tip', version: 'Version note' } as const;

function exercise(e: Exercise): string {
  const head = `**Practice: ${oneLine(e.title)}**\n\n${plain(e.prompt)}`;
  const tail = e.explanation ? `\n\n${plain(e.explanation)}` : '';
  if (e.kind === 'choose') {
    return `${head}\n\n${e.options.map((o, i) => `${i + 1}. ${oneLine(o.text)}`).join('\n')}\n\n**Worked answer**\n\n${e.options.map((o) => `- ${o.correct ? '**Right**' : 'Not quite'}: ${oneLine(o.text)}. ${oneLine(o.why)}`).join('\n')}${tail}`;
  }
  if (e.kind === 'order') return `${head}\n\n**Correct order**\n\n${numbered(e.items)}${tail}`;
  if (e.kind === 'flaws') {
    return `${head}\n\n${fence(e.subject)}\n\n**Real problems**\n\n${bullets(e.flaws.filter((f) => f.real).map((f) => `${f.text}. ${f.why}`))}${e.improved ? `\n\n**A better version**\n\n${fence(e.improved)}` : ''}${tail}`;
  }
  return `${head}\n\n${fence(e.lines.map((l, i) => `${String(i + 1).padStart(2)}  ${l}`).join('\n'), e.lang)}\n\n**What is wrong**\n\n${bullets(e.issues.map((x) => `Line ${x.line}, ${x.title}. ${x.why} Fix: ${x.fix}`))}${tail}`;
}

function block(b: Block): string {
  switch (b.type) {
    case 'text': return plain(b.md);
    case 'callout': return `**${TONE[b.tone]}${b.title ? `: ${oneLine(b.title)}` : ''}.** ${plain(b.md)}`;
    case 'code': return `${b.title ? `**${oneLine(b.title)}**\n\n` : ''}${fence(b.code, b.lang)}${b.note ? `\n\n${plain(b.note)}` : ''}`;
    case 'diagram': {
      const nodes = Object.values(b.nodes);
      return `**${oneLine(b.title)}**${b.caption ? `\n\n${plain(b.caption)}` : ''}${nodes.length ? `\n\n${nodes.map((n) => `- **${oneLine(n.title)}**: ${oneLine(n.what)}${n.example ? ` Example: ${oneLine(n.example)}` : ''}`).join('\n')}` : ''}`;
    }
    case 'compare': return `**${oneLine(b.title)}**\n\n| | ${b.columns.map(cell).join(' | ')} |\n| --- | ${b.columns.map(() => '---').join(' | ')} |\n${b.rows.map((r) => `| **${cell(r.label)}** | ${r.cells.map(cell).join(' | ')} |`).join('\n')}`;
    case 'workflow': return `**${oneLine(b.title)}**\n\n${b.steps.map((s, i) => `${i + 1}. **${oneLine(s.title)}**: ${oneLine(s.what)} Why: ${oneLine(s.why)} Ask Claude: \`${s.ask.replace(/`/g, "'").replace(/\s+/g, ' ')}\``).join('\n')}`;
    case 'promptCompare': return `**${oneLine(b.title)}**\n\n**Weak prompt**\n\n${fence(b.bad)}\n\n**Better prompt**\n\n${fence(b.good)}\n\n**Why it is better**\n\n${bullets(b.why)}`;
    case 'promptBuilder': return `**${oneLine(b.title)}**\n\n${plain(b.scenario)}\n\n${b.fields.map((f) => `- **${oneLine(f.label)}**: ${oneLine(f.hint)} Example: ${oneLine(f.example)}`).join('\n')}`;
    case 'video': return `${parseYouTube(b.url) ? `!video[${oneLine(b.title).replace(/[\]\n]/g, ' ')}](${b.url})` : `[${oneLine(b.title)}](${b.url})`}\n\n${plain(b.blurb)} (${b.minutes} min)`;
    case 'tabs': return b.tabs.map((t) => `**${oneLine(t.label)}**\n\n${plain(t.md)}`).join('\n\n');
    case 'mindmap': return `**${oneLine(b.center)}**\n\n${b.branches.map((br) => `- **${oneLine(br.label)}**\n${br.items.map((i) => `  - ${oneLine(i.label)}: ${oneLine(i.detail)}`).join('\n')}`).join('\n')}`;
    case 'exercise': return exercise(b.exercise);
    case 'scenario': return `**Scenario: ${oneLine(b.title)}**\n\n${plain(b.problem)}\n\n**Context to give Claude**\n\n${bullets(b.context)}\n\n**A prompt to start with**\n\n${fence(b.prompt)}\n\n**Approach**\n\n${numbered(b.approach)}\n\n**Common mistakes**\n\n${bullets(b.mistakes)}\n\n**Check before you finish**\n\n${bullets(b.checklist)}`;
    case 'claudeUi': return 'Try it hands on: [open the Claude Code simulator](#/playground).';
  }
}

const question = (q: Question | (Question & { module: string }), prefix = ''): CourseQuestion => ({
  id: `${prefix}${q.id}`.slice(0, 40),
  q: `${q.scenario ? `${oneLine(q.scenario)}\n\n` : ''}${oneLine(q.q)}`,
  options: q.options.map((o) => oneLine(o.text)), answer: q.answer,
});

function lessonBody(l: Lesson, intro: string | null): string {
  const parts = [
    ...(intro ? [intro] : []),
    ...(l.summary ? [`**In short:** ${oneLine(l.summary)}`] : []),
    `About ${l.minutes} minutes.`,
    `## What you will learn\n\n${bullets(l.objectives)}`,
    ...l.blocks.map(block),
  ];
  return parts.join('\n\n');
}

function assignmentBody(a: Assignment): string {
  return [
    plain(a.brief),
    `**Steps**\n\n${numbered(a.steps)}`,
    `**What to hand in**\n\n${plain(a.deliverable)}`,
    ...(a.hint ? [`**Hint**\n\n${plain(a.hint)}`] : []),
    ...(a.example ? [`**What good looks like**\n\n${plain(a.example)}`] : []),
    `**Check your own work first**\n\n${bullets(a.checklist)}`,
    'Hand in a written answer, a link to your repository or document, or both. Your reviewer replies with feedback.',
    ...(a.minutes ? [`About ${a.minutes} minutes.`] : []),
  ].join('\n\n');
}

export function claudeFdeCourse(): ProgramCourse {
  const lessons: CourseLesson[] = [];
  for (const m of modules) {
    const section = `Module ${m.number}: ${m.title}`;
    const intro = `**${oneLine(m.tagline)}**\n\n**By the end of module ${m.number} you can:**\n\n${bullets(m.outcomes)}`;
    m.lessons.forEach((l, i) => {
      lessons.push({ id: l.id, title: l.title, body: lessonBody(l, i === 0 ? intro : null), section });
      if (l.quiz.length) lessons.push({ id: `${l.id}-q`, title: `Quiz: ${l.title}`, body: 'Check what you took from the lesson. Select all answers that apply where the question says so.', kind: 'quiz', section, passMark: 70, questions: l.quiz.map((q) => question(q, `${l.id}-`)) });
    });
    for (const a of m.assignments) lessons.push({ id: a.id, title: `Assignment: ${a.title}`, body: assignmentBody(a), kind: 'assignment', section });
  }
  const withCerts = withCertifications(lessons).lessons;
  const tasks = claudeFinal.practical;
  const brief = [
    'Hand in the three practical tasks below, in one answer. For each task give a short written account of what you did and a link a reviewer can open (a repository, a document or a recording).',
    ...tasks.map((t, i) => `## Task ${i + 1}: ${oneLine(t.title)}\n\n${plain(t.brief)}\n\n**The reviewer checks that:**\n\n${bullets(t.criteria)}`),
  ].join('\n\n');
  return {
    slug: CLAUDE_SLUG,
    title: 'Claude AI FDE Program',
    summary: 'AI assisted engineering with Claude Code, in nine modules: from your first prompt to an end to end client case. Lessons, quizzes, assignments, a final quiz and a reviewed final assessment.',
    body: {
      lessons: withCerts, passMark: claudeFinal.passMark,
      quiz: claudeFinal.questions.map((q) => question(q, 'f-')),
      final: {
        title: 'Practical tasks',
        brief,
        criteria: ['Each task meets the checks listed under it', 'The work is yours, and you can explain the choices you made', 'Every link opens for the reviewer'],
      },
    },
  };
}

/* ---------------- Salesforce FDE ---------------- */
const MODULE_NAME: Record<string, string> = Object.fromEntries(modules.map((m) => [m.id, `Module ${m.number}, ${m.title}`]));

function sfBody(i: SfItem): string {
  const lines = [
    `**${i.kind}** from ${i.provider}.${i.minutes ? ` About ${fmtHours(i.minutes)}${i.est ? ' (an estimate: the provider does not publish a duration)' : ''}.` : i.kind === 'Exam' ? ' Sitting time is not counted.' : ''}`,
    `[Open ${i.title}](${i.url})`,
    ...(i.note ? [oneLine(i.note)] : []),
    ...(i.login ? ['This page needs a free login.'] : []),
    ...(i.partner ? ['This is on the Partner Learning Camp: someone has to invite you to the partner portal first. Ask your reviewer.'] : []),
    ...(i.module && MODULE_NAME[i.module] ? [`Related practice: [${MODULE_NAME[i.module]}](#/courses/${CLAUDE_SLUG}) in the Claude AI FDE Program.`] : []),
  ];
  return lines.join('\n\n');
}

/** The steps of one level: required items only (optional and pending ones are listed in the intro and not counted). */
function sfLevelLessons(level: SfLevelInfo): { lessons: CourseLesson[]; optional: SfItem[] } {
  const lessons: CourseLesson[] = [];
  const optional: SfItem[] = [];
  for (const stage of level.stages) {
    const section = level.stages.length === 1 ? `${level.title} steps` : `${level.title}, ${stage.title}`;
    for (const i of stage.items) {
      if (i.status !== 'Required') { optional.push(i); continue; }
      const proof = i.kind === 'Superbadge' || i.kind === 'Exam';
      lessons.push(proof
        ? { id: i.id, title: i.kind === 'Exam' ? `Exam: ${i.title.replace(/ exam$/, '')}` : i.title, section, kind: 'assignment',
          body: `${sfBody(i)}\n\n## What to hand in\n\n${i.kind === 'Exam' ? 'The result of your exam: a link to your credential or badge, or a screenshot of the pass in a document. ' : 'A link to your public Trailhead superbadge, or a screenshot of the earned badge in a document. '}Add a line on what was hardest. Your reviewer checks it before it counts.` }
        : { id: i.id, title: i.title, section, body: `${sfBody(i)}\n\nWhen you have finished it, mark this step as done.` });
    }
  }
  return { lessons, optional };
}

/**
 * The three levels of the Salesforce FDE program, each a course of its own: its own steps, final quiz, final assessment,
 * reviewer and certificate, so a person is assigned and certified at the level they work at. The final quiz questions are
 * a draft split by what they test (see finalSalesforce.ts); a Salesforce lead should review the split and the three
 * final assessments before they are used to certify anyone.
 */
const SF_COURSE: Record<SfLevel, { slug: string; title: string; quiz: string[] }> = {
  associate: {
    slug: SALESFORCE_SLUGS.associate, title: 'Salesforce FDE Associate',
    quiz: ['sf1', 'sf2', 'sf3', 'sf4', 'sf6'],
  },
  fde: {
    slug: SALESFORCE_SLUGS.fde, title: 'Salesforce FDE',
    quiz: ['sf5', 'sf7', 'sf8', 'sf9', 'sf11'],
  },
  senior: {
    slug: SALESFORCE_SLUGS.senior, title: 'Salesforce Senior FDE',
    quiz: ['sf8', 'sf9', 'sf10', 'sf11', 'sf12'],
  },
};

export function salesforceLevelCourse(id: SfLevel): ProgramCourse {
  const level = SF_LEVELS.find((l) => l.id === id)!;
  const meta = SF_COURSE[id];
  const { lessons, optional } = sfLevelLessons(level);
  const idx = SF_LEVELS.indexOf(level);
  const prev = SF_LEVELS[idx - 1], next = SF_LEVELS[idx + 1];
  const mins = sfMinutes(level.stages.flatMap((s) => s.items));
  const first: CourseLesson = {
    id: `sf-start-${id}`, title: 'How this level works', section: 'Start here',
    body: [
      `**${level.title}** (${level.years}): ${oneLine(level.owns)} This is one of three levels of the Concretio Salesforce FDE program, each its own course. It uses Trailhead, Anthropic Academy and partner learning${id === 'associate' ? `, plus the [Claude AI FDE Program](#/courses/${CLAUDE_SLUG}) for the hands on Claude Code skills` : ''}.`,
      `## What is in this level\n\n- ${lessons.length} required steps${mins ? `, about ${fmtHours(mins)} of learning (exams are not counted)` : ''}.\n- A final assignment at the end: a shared guide (from use case to live agent), then a Stage 1 use case proposal and a Stage 2 solution build.\n- A final quiz of ${meta.quiz.length} questions.\n- The Stage 2 build is the final assessment your reviewer approves. Only then is the level complete and the certificate unlocked.`,
      '## How the steps work\n\n- **Courses, trails and exam prep** are steps you read or complete elsewhere, then mark as done here.\n- **Superbadges and exams** are assignment steps: you hand in proof (a badge or credential link) and your reviewer checks it.\n- If you already hold a credential from a step, hand in the proof for that step and move on.',
      `## Where this level sits\n\n${prev ? `Before this: **${prev.title}** (${prev.years}). ` : 'This is where the program starts. '}${next ? `After this: **${next.title}** (${next.years}).` : 'This is the top level of the program.'} Each level is assigned and certified on its own, so you only do the level that fits where you are.`,
      ...(optional.length ? [`## Optional and pending steps\n\nThese do not count toward completion.\n\n${optional.map((i) => `- [${i.title}](${i.url}) (${i.status.toLowerCase()}${i.minutes ? `, about ${fmtHours(i.minutes)}` : ''})`).join('\n')}`] : []),
    ].join('\n\n'),
  };
  const ids = new Set(meta.quiz);
  return {
    slug: meta.slug,
    title: meta.title,
    summary: `${level.title} (${level.years}) of the Concretio Salesforce FDE program, version 2.2: ${oneLine(level.owns).replace(/\.$/, '')}. Trailhead, Anthropic Academy and partner learning, proof from your badges and exams, a final quiz and a reviewed final assessment.`,
    body: {
      lessons: [first, ...lessons, ...guideLessons(), stage1Lesson(id)], passMark: finalSalesforce.passMark,
      quiz: finalSalesforce.questions.filter((q) => ids.has(q.id)).map((q) => question(q, 'sf-')),
      final: SF_BRIEFS[id].final,
    },
  };
}

/** The three level courses, lowest level first. */
export const salesforceFdeCourses = (): ProgramCourse[] => SF_LEVELS.map((l) => salesforceLevelCourse(l.id));
