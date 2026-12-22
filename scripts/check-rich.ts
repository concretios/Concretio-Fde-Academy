// Renders Markdown through the lesson renderer (src/ui/index.tsx) and checks the parts that used to come out as plain text:
// quotes (with a heading and a list inside), horizontal rules, italics, checklists and a bold label ending a line.
// The renderer imports stylesheets and import.meta.glob, so it is loaded through Vite's server-side loader.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
const { Rich } = (await vite.ssrLoadModule('/src/ui/index.tsx')) as { Rich: (p: { md: string }) => unknown };

const md = `# Assignment Brief: Associate FDE
> **Purpose**
> Read this after the *Agentforce Use Case Learning Guide*. It states what a submission should contain.
---
## 1. Your assignment
Deliver a **simple agent**.
> ### An agent with a couple of actions
>
> One agent, one or two topics.
>
> **Example shape:** A support agent with two actions:
> 1. Looks up a record.
> 2. Hands over to a person.
## 9. Self-check
- [ ] The use case is your own.
- [x] Every KPI has a target.
5 * 3 * 2 stays text.
> **Final milestone assignment brief**  
> Reference use cases show scope only.`;
const html = renderToStaticMarkup(createElement(Rich as never, { md }));
let bad = 0;
const must = (name: string, ok: boolean) => { if (!ok) { bad++; console.error('FAIL', name); } else console.log('ok  ', name); };
must('a box for each quote', (html.match(/<blockquote class="rich-quote"/g) ?? []).length === 3);
must('no raw ">" left', !/(^|>)\s*&gt;/.test(html));
must('heading inside a quote', /<blockquote[^>]*><div class="rich"><h4 class="rich-h">/.test(html));
must('ordered list inside a quote', /<blockquote[\s\S]*?<ol><li>/.test(html));
must('rule drawn, no raw dashes', html.includes('<hr class="rich-hr"/>') && !html.includes('>---<'));
must('italics', html.includes('<em>Agentforce Use Case Learning Guide</em>'));
must('title is a level 1 heading', html.includes('rich-h l1'));
must('checklist', html.includes('rich-task') && html.includes('rich-check on') && html.includes('aria-label="Not done"'));
must('spaced stars stay text', html.includes('5 * 3 * 2 stays text.') && !html.includes('<em> 3 </em>'));
must('bold label keeps its own line', /<strong>Purpose<\/strong><br\/>/.test(html));
must('two trailing spaces keep a break', /<strong>Final milestone assignment brief<\/strong><br\/>/.test(html));
// The certification steps of the Claude course: the credentials table and the links must render, and every link must be an Anthropic address.
const { certificationSteps } = (await vite.ssrLoadModule('/server/certifications.ts')) as { certificationSteps: () => { step: { id: string; body: string } }[] };
const certRendered = certificationSteps().map(({ step }) => ({ id: step.id, html: renderToStaticMarkup(createElement(Rich as never, { md: step.body })) }));
const certAll = certRendered.map((r) => r.html).join('\n');
must('every free course has a link', certRendered.filter((r) => r.id.startsWith('cert-free-')).every((r) => /<a [^>]*href="https:\/\/academy\.claude\.com\/courses\//.test(r.html)));
must('credentials table has all four rows', (certRendered.find((r) => r.id === 'cert-path-request')!.html.match(/<td><span>Claude Certified [^<]*<\/span><\/td>/g) ?? []).length === 4);
must('no raw markdown left in certification steps', !/\*\*|\]\(https/.test(certAll));
const hosts = [...certAll.matchAll(/href="https?:\/\/([^\/"]+)/g)].map((m) => m[1]);
must('only Anthropic addresses are linked', hosts.length > 0 && hosts.every((h) => h === 'academy.claude.com' || h === 'claude.com'));
await vite.close();
process.exit(bad ? 1 : 0);
