// Anthropic's certifications as steps of the Claude AI FDE course.
//
// Free: short courses on Anthropic's own Academy that end in a completion badge. Each one sits next to the lesson it
// supports, as a step the learner can take or skip.
// Paid: the proctored Claude Certified exams. They are open to Claude Partner Network members only, so they get a closing
// module of two assignments: the learner asks the reviewer to match them to a credential, then hands in the result.
//
// Facts here come from Anthropic's own pages: academy.claude.com/courses (course list and "Completion badge" labels)
// and claude.com/resources/articles/four-role-based-claude-certifications (the four exams, dated 2026-07-23).
// Anthropic's pages do not state an exam price, question count or pass mark, so none is written here. Check before adding any.
import type { CourseLesson } from '../shared/courses.js';

const ACADEMY = 'https://academy.claude.com/courses';

interface FreeCourse { id: string; after: string; title: string; slug: string; why: string }

/** `after` is the id of the step the course follows; the new step joins that step's module. */
export const FREE_COURSES: FreeCourse[] = [
  { id: 'cert-free-claude-101', after: 'm1-l1-q', title: 'Claude 101', slug: 'claude-101',
    why: 'You have just seen how AI coding tools work. The starter course on Claude from Anthropic is a good companion to it.' },
  { id: 'cert-free-claude-code-101', after: 'm2-l1-q', title: 'Claude Code 101', slug: 'claude-code-101',
    why: 'You have installed Claude Code and signed in. Anthropic\'s own introduction is a good second pass before the interface and permissions lesson.' },
  { id: 'cert-free-claude-code-in-action', after: 'm3-l3-q', title: 'Claude Code in action', slug: 'claude-code-in-action',
    why: 'You have now been through the whole workflow: explore, plan, implement, test and review. The course on Claude Code in practice from Anthropic is a good way to compare your approach with theirs.' },
  { id: 'cert-free-give-claude-the-right-context', after: 'm4-l3-q', title: 'Give Claude the right context', slug: 'give-claude-the-right-context',
    why: 'This module was about context: prompts, CLAUDE.md, memory and the context window. Anthropic has a course on the same topic.' },
  { id: 'cert-free-intro-mcp', after: 'm5-l2-q', title: 'Introduction to Model Context Protocol', slug: 'introduction-to-model-context-protocol',
    why: 'The lesson you just finished used MCP to connect Claude to other tools. This course explains the protocol behind it.' },
  { id: 'cert-free-intro-evals', after: 'm7-l3-q', title: 'Introduction to evals', slug: 'introduction-to-evals',
    why: 'This module was about making AI-written code safe to ship. Evals are how you measure whether a Claude-based feature keeps working as you change it.' },
];

function freeStep(c: FreeCourse): CourseLesson {
  return {
    id: c.id,
    title: `Optional: ${c.title}, free course and badge from Anthropic`,
    optional: true,
    body: [
      `**Optional. Free. It earns a completion badge from Anthropic.**`,
      `Take [${c.title}](${ACADEMY}/${c.slug}) on Anthropic's own Academy.`,
      `**Why here:** ${c.why}`,
      `**How this step works:**\n\n- Open the course, work through it, and keep the badge it gives you.\n- Nothing here is marked by your reviewer, and the course does not wait for it: you can finish without it.\n- Mark it done if you want it to show in your progress.`,
    ].join('\n\n'),
  };
}

export const CERT_SECTION = 'Module 10: Claude certifications (optional)';
export const CERT_REQUEST_ID = 'cert-path-request';
export const CERT_PROOF_ID = 'cert-path-proof';
/** Steps an earlier version of this module had. They are removed when the module is brought up to date. */
export const RETIRED_IDS = ['cert-path-overview'];

const CREDENTIALS = `| Credential | For | What Anthropic says it covers |
| --- | --- | --- |
| Claude Certified Associate: Foundations | Anyone working on Claude-related projects: consultants, project leads, business and technical roles | Practical, everyday use of Claude |
| Claude Certified Developer: Foundations | Engineers building applications with Claude | Training on the Claude API, tool use and agent development |
| Claude Certified Architect: Foundations | Solution architects who design and build agent systems with Claude | Designing and building agent systems |
| Claude Certified Architect: Professional | The advanced credential, built for the scale of large enterprises | Integration architecture, governance and evaluation |`;

/** Step 1: the learner asks their reviewer to match them to a credential. Approving it means the reviewer has chosen one with them. */
export function certRequestStep(): CourseLesson {
  return {
    id: CERT_REQUEST_ID,
    title: 'Assignment: Ask your reviewer to match you to a Claude certification',
    kind: 'assignment',
    optional: true,
    section: CERT_SECTION,
    body: [
      `**Optional. Nothing here holds up your course or your certificate.** This is for you if you want to earn one of Anthropic's paid, proctored credentials. Your reviewer helps you pick the one that fits and what to do next.`,
      `## The four credentials\n\n${CREDENTIALS}\n\nAnthropic describes the path as starting at a foundation level and moving up to the professional level.`,
      `## How you start, step by step\n\n1. **Read the table** and note the one or two credentials that match your work today.\n2. **Check your company.** The exams are open to members of the Claude Partner Network only. Anthropic says membership is free, and a firm registers its people at [claude.com/partners](https://claude.com/partners). You cannot book an exam on your own. If you do not know whether your company is a member, ask your manager.\n3. **Hand in this assignment** with the details below.\n4. **Wait for your reviewer's reply.** When they accept your request, their feedback names the credential they matched you to and what to do next. Read it before you book anything.\n5. **Prepare and sit the exam.** Anthropic's prep courses are in its Partner Academy. Every exam is proctored through Pearson Professional Assessments and you must verify your identity first.\n6. **Come back to the next step** and hand in your result.`,
      `## What to write in your hand-in\n\n- **Your role** and what you work on with Claude today.\n- **The credential you think fits you, and why.** Name a second choice if you are unsure.\n- **Your company:** is it a Claude Partner Network member? If you do not know, say so and who you will ask.\n- **When you would like to sit the exam**, roughly.\n- A **link** is optional here. Use it if you have a profile or page that shows your work.`,
      `## What your reviewer does\n\n- They read your request and check that the credential fits your role.\n- They **accept** it once you and they agree on one credential and a first step. Their feedback tells you which credential and what to do next.\n- If something is missing, for example the company question, they reply with what to add and you hand in again.\n- Accepting the request does not book anything and does not promise a seat. Booking goes through your company's Partner Network contact.`,
      `## What this course does and does not cover\n\n- This course teaches Claude Code and client delivery. It is not a preparation course for any of the four exams.\n- The Developer exam covers the Claude API, tool use and agents. The free courses *Building with the Claude API* and *Tool use with the Messages API* on the [Anthropic Academy](${ACADEMY}) are the closest free reading, but check the Partner Academy for the official prep.\n- The public Anthropic pages we read do not state an exam price, number of questions or pass mark, and they may change. Get these from the Partner Academy before you book.`,
    ].join('\n\n'),
  };
}

/** Step 2: the learner hands in the result. Accepting it marks the certification done. */
export function certProofStep(): CourseLesson {
  return {
    id: CERT_PROOF_ID,
    title: 'Assignment: Hand in your Claude certification',
    kind: 'assignment',
    optional: true,
    section: CERT_SECTION,
    body: [
      `**Optional. Do this after your reviewer has accepted your request** in the step before this one, and after you have sat the exam.`,
      `## What to hand in\n\n- **Which credential you earned**, by its full name.\n- **Proof**, either or both:\n  - the link to your digital badge (Anthropic issues badges through Credly), or\n  - your credential or badge ID, and the date you passed.\n- If you did not pass, say so and what you plan to do next. Your reviewer can accept that as an honest update, or ask you to hand in again once you have a result.`,
      `## What your reviewer does\n\n- They open the badge link or check the details you gave.\n- When it is right, they **accept** the hand-in. The certification then shows as done for you.\n- If the link does not open or does not match your name, they reply with what to fix and you hand in again.`,
    ].join('\n\n'),
  };
}

/** Where each new step goes, in order: the free ones inside their module, then the closing module at the end. */
export function certificationSteps(): { step: CourseLesson; after: string | null }[] {
  return [...FREE_COURSES.map((c) => ({ step: freeStep(c), after: c.after as string | null })), { step: certRequestStep(), after: null }, { step: certProofStep(), after: null }];
}

/** Same text for the same content whatever the key order (a database may reorder keys). */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x));

/**
 * Brings the certification steps of a lesson list up to date: each free course straight after its anchor step, in that step's
 * module, and the closing module at the end. A step that is missing is added, one that differs from this file is rewritten in
 * place (so edits made to these steps in the course builder are replaced), retired steps are removed. Every other step is left as it is.
 * Returns a new list and what happened to which ids.
 */
export function withCertifications(lessons: CourseLesson[]): { lessons: CourseLesson[]; added: string[]; updated: string[]; removed: string[] } {
  let out = lessons.slice();
  const added: string[] = [], updated: string[] = [], removed: string[] = [];
  const gone = out.filter((l) => RETIRED_IDS.includes(l.id)).map((l) => l.id);
  out = out.filter((l) => !RETIRED_IDS.includes(l.id)); removed.push(...gone);
  for (const { step, after } of certificationSteps()) {
    const have = out.findIndex((l) => l.id === step.id);
    if (have >= 0) {
      const next = { ...step, section: step.section ?? out[have].section };
      if (canon(out[have]) !== canon(next)) { out[have] = next; updated.push(step.id); }
      continue;
    }
    if (after === null) { out.push(step); added.push(step.id); continue; }
    const at = out.findIndex((l) => l.id === after);
    if (at < 0) throw new Error(`Cannot place "${step.title}": the step ${after} is not in this course.`);
    out.splice(at + 1, 0, { ...step, section: out[at].section });
    added.push(step.id);
  }
  return { lessons: out, added, updated, removed };
}
