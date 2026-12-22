// Anthropic's certifications as steps of the Claude AI FDE course.
//
// Free: short courses on Anthropic's own Academy that end in a completion badge. Each one sits next to the lesson it
// supports, as a step the learner can take or skip.
// Paid: the proctored Claude Certified exams. They are open to Claude Partner Network members only, so they get one closing
// module that explains the path instead of a graded step.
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
    body: [
      `**Optional. Free. It earns a completion badge from Anthropic.**`,
      `Take [${c.title}](${ACADEMY}/${c.slug}) on Anthropic's own Academy.`,
      `**Why here:** ${c.why}`,
      `**How this step works:**\n\n- Open the course, work through it, and keep the badge it gives you.\n- It is not marked by your reviewer and does not count towards the final quiz or the assessment.\n- Mark this step done when you have taken the course, or when you have decided to skip it.`,
    ].join('\n\n'),
  };
}

export const CERT_SECTION = 'Module 10: Claude certifications (optional)';
export const CERT_PATH_ID = 'cert-path-overview';

/** The closing module: the paid exams, explained, with no graded work. */
export function certPathStep(): CourseLesson {
  return {
    id: CERT_PATH_ID,
    title: 'The Claude certification path',
    section: CERT_SECTION,
    body: [
      `**This module is optional. Nothing in it is graded, and your certificate for this course does not depend on it.**`,
      `Anthropic offers proctored exams that lead to the Claude Certified credentials. They are separate from this course and from the free badges above.`,
      `## The four credentials\n\n| Credential | For | What Anthropic says it covers |\n| --- | --- | --- |\n| Claude Certified Associate: Foundations | Anyone working on Claude-related projects: consultants, project leads, business and technical roles | Practical, everyday use of Claude |\n| Claude Certified Developer: Foundations | Engineers building applications with Claude | Training on the Claude API, tool use and agent development |\n| Claude Certified Architect: Foundations | Solution architects who design and build agent systems with Claude | Designing and building agent systems |\n| Claude Certified Architect: Professional | The advanced credential, built for the scale of large enterprises | Integration architecture, governance and evaluation |\n\nAnthropic describes the path as starting at a foundation level and moving up to the professional level.`,
      `## Who can sit the exams\n\n- Exams are available to **members of the Claude Partner Network**. They are not open to the general public.\n- Anthropic says membership is free. A firm registers its people at [claude.com/partners](https://claude.com/partners).\n- If your company is not a member, ask your manager whether it plans to join. You cannot book an exam on your own.`,
      `## How the exams work\n\n- Every exam is proctored, through Pearson Professional Assessments, and you must verify your identity first.\n- Passing earns a digital badge, issued through Credly.\n- Anthropic's prep courses for the exams are in its **Partner Academy**.`,
      `## What this course does and does not cover\n\n- This course teaches Claude Code and client delivery. It is not a preparation course for any of the four exams.\n- The Developer exam covers the Claude API, tool use and agents. The free courses *Building with the Claude API* and *Tool use with the Messages API* on the [Anthropic Academy](${ACADEMY}) are the closest free reading, but check the Partner Academy for the official prep.`,
      `## Check before you plan\n\nThe public Anthropic pages we read do not state the exam price, number of questions or pass mark, and they may change. Get these from the Partner Academy before you book. Mark this step done once you know which credential, if any, you want to aim for.`,
    ].join('\n\n'),
  };
}

/** Where each new step goes, in order: the free ones inside their module, then the closing module at the end. */
export function certificationSteps(): { step: CourseLesson; after: string | null }[] {
  return [...FREE_COURSES.map((c) => ({ step: freeStep(c), after: c.after as string | null })), { step: certPathStep(), after: null }];
}

/**
 * Adds the certification steps to a lesson list: each free course straight after its anchor step, in that step's module,
 * and the closing module at the end. Steps that are already there (same id) are left exactly as they are.
 * Returns a new list and the ids it added.
 */
export function withCertifications(lessons: CourseLesson[]): { lessons: CourseLesson[]; added: string[] } {
  const out = lessons.slice();
  const added: string[] = [];
  for (const { step, after } of certificationSteps()) {
    if (out.some((l) => l.id === step.id)) continue;
    if (after === null) { out.push(step); added.push(step.id); continue; }
    const at = out.findIndex((l) => l.id === after);
    if (at < 0) throw new Error(`Cannot place "${step.title}": the step ${after} is not in this course.`);
    out.splice(at + 1, 0, { ...step, section: out[at].section });
    added.push(step.id);
  }
  return { lessons: out, added };
}
