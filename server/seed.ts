// Sample courses added once to an empty platform, so a fresh install has something to open.
// They are ordinary admin-made courses: an admin can edit, replace or archive them in the builder,
// and they are never added again once a course with the same link exists.
import { validateCourseInput, type Course } from '../shared/courses.js';
import type { Store } from './store.js';

const ONBOARDING = {
  title: 'Onboarding: your first week at Concretio',
  summary: 'Sample content for testing. Who we are, how we work, your accounts and tools, security basics and what to do in week one. HR replaces this text before launch.',
  body: {
    passMark: 80,
    lessons: [
      {
        id: 'welcome', title: 'Welcome to Concretio',
        body: `## Who we are
Concretio builds software for clients, from Salesforce solutions to AI assisted products. Small teams own a client problem from the first call to the release.

## What this course covers
- How we work day to day
- Your accounts and tools
- Security basics everyone must follow
- What to do in your first week

Each lesson takes about five minutes. Mark it as done when you finish, then take the short quiz at the end.`,
      },
      {
        id: 'how-we-work', title: 'How we work',
        body: `## Teams and projects
Every project has a lead, a small delivery team and one person from QA. Work is planned in Zoho Projects as tasks with clear acceptance criteria.

## Daily rhythm
- A short stand up with your team each morning
- Log your hours against the right task before the end of the day
- Ask early: a question in the team channel beats a day lost

## Reviews
Every change is reviewed by someone else before it reaches a client. Reviews are about the work, never the person.`,
      },
      {
        id: 'accounts-and-tools', title: 'Your accounts and tools',
        body: `## On day one you get
- A Concretio Google account for mail, calendar and documents
- Access to Zoho Projects for tasks and time logs
- Access to the team chat
- Accounts for the client tools your project needs, requested by your lead

## If something is missing
Write to your manager with the tool name and why you need it. Never borrow someone else's login.`,
      },
      {
        id: 'security-basics', title: 'Security basics',
        body: `## Passwords
- Use the company password manager for every account
- Never reuse a password
- Turn on two step sign in wherever it is offered

## Client data
Client data stays in client systems. Do not copy it to personal devices, personal accounts or public AI tools.

## Phishing
Check the sender before you click. If an email asks you to sign in or pay, report it to IT and do not reply.`,
      },
      {
        id: 'first-week', title: 'Your first week',
        body: `## Checklist
1. Finish this course
2. Meet your manager and your team
3. Set up your laptop and accounts
4. Read the handbook sections your manager points you to
5. Pick a first small task with your lead

## Next course
Engineers continue with the FDE Program: AI assisted engineering with Claude Code. Find it on the Home page.`,
      },
    ],
    quiz: [
      { id: 'q1', q: 'Where are project tasks planned and hours logged?', options: ['In a personal notebook', 'In Zoho Projects', 'In the team chat only'], answer: 1 },
      { id: 'q2', q: 'A tool you need is missing on day one. What do you do?', options: ['Use a colleague\'s login', 'Wait until someone notices', 'Ask your manager, naming the tool and why'], answer: 2 },
      { id: 'q3', q: 'Can you paste client data into a public AI tool?', options: ['Yes, if it saves time', 'No, client data stays in client systems'], answer: 1 },
      { id: 'q4', q: 'An email asks you to sign in through a link. What is the safe move?', options: ['Click it quickly', 'Check the sender and report it to IT', 'Forward it to your team'], answer: 1 },
      { id: 'q5', q: 'Who reviews your change before it reaches a client?', options: ['Nobody, if it is small', 'Someone else on the team', 'The client'], answer: 1 },
    ],
  },
};

const SAMPLES: { id: string; slug: string; input: unknown }[] = [{ id: 'onboarding', slug: 'onboarding', input: ONBOARDING }];

/**
 * Adds the sample courses to a new, empty academy only. Once any course exists the samples are never added again,
 * so an admin who deletes a sample keeps it deleted across restarts and deploys.
 */
export async function seedCourses(store: Store): Promise<void> {
  if ((await store.listCourses()).length > 0) return;
  for (const s of SAMPLES) {
    let n = 0;
    const v = validateCourseInput(s.input, () => `x${++n}`);
    if (!v.ok) throw new Error(`Sample course ${s.slug} is invalid: ${v.error}`);
    const now = Date.now();
    const c: Course = { id: s.id, slug: s.slug, ...v.value, status: 'published', createdBy: null, createdAt: now, updatedAt: now, publishedAt: now };
    await store.putCourse(c);
  }
}
