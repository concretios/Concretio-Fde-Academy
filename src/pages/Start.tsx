import { useMemo, useState } from 'react';
import { conceptList, lessonById, moduleById } from '../content';
import { href } from '../lib/router';
import { hours, totalMinutes } from '../lib/stats';
import { actions, useProgress } from '../lib/store';
import { LEVELS, TRACKS, type TrackInfo } from '../lib/tracks';
import { Badge, EmptyState, LinkButton, PageHead, Rich, showConcept } from '../ui';

/** Three buttons. One click saves the level and opens the first lesson, so a new learner starts in a single step. */
export function LevelPicker() {
  const pick = (t: TrackInfo) => {
    actions.setTrack(t.id);
    const mod = moduleById(t.startModule);
    if (mod) window.location.hash = href('lesson', mod.lessons[0].id);
  };
  return (
    <div className="levelpick">
      {TRACKS.map((t) => (
        <button key={t.id} className="levelbtn" onClick={() => pick(t)}>
          <span><b>{t.title}</b><small>{t.who}</small></span>
          <span className="go" aria-hidden="true">→</span>
        </button>
      ))}
    </div>
  );
}

export function StartPage() {
  const p = useProgress();
  const t = totalMinutes();
  const chosen = TRACKS.find((x) => x.id === p.track);
  const startMod = chosen ? moduleById(chosen.startModule) : undefined;
  const firstLesson = startMod ? lessonById(startMod.lessons[0].id) : undefined;
  return (
    <div className="stack page-gap">
      <PageHead kicker="Start here" title="Welcome. Let us find your starting point.">
        Pick the description that fits you best. You can change it any time, and nothing is locked.
      </PageHead>

      <ul className="tcards">
        {TRACKS.map((x) => (
          <li key={x.id}>
            <button type="button" className={`tcard lc-pick ${p.track === x.id ? 'chosen' : ''}`} onClick={() => actions.setTrack(x.id)} aria-pressed={p.track === x.id}>
              <h3 className="tcard-title">{x.title}</h3>
              <p className="tcard-desc lc-noclamp">{x.who}</p>
              {p.track === x.id && <div className="tcard-foot"><Badge tone="ok">Your starting point</Badge></div>}
            </button>
          </li>
        ))}
      </ul>

      {chosen && firstLesson && (
        <div className="callout lc-callout">
          <div className="ct">Your first step</div>
          <p>{chosen.advice}</p>
          <div className="row">
            <LinkButton variant="primary" href={href('lesson', firstLesson.lesson.id)}>Start: {firstLesson.lesson.title}</LinkButton>
            {chosen.id === 'pro' && <LinkButton href={href('knowledge')}>Open knowledge checks</LinkButton>}
          </div>
        </div>
      )}

      <section className="dsec lc-sec">
      <h2 className="t-section">How it works</h2>
      <ul className="tcards lc-four">
        {[
          ['1. Read a lesson', 'Each one takes 20 to 55 minutes. Click any highlighted term to see a plain explanation.'],
          ['2. Try the exercises', 'Short practice inside the lesson. You cannot break anything.'],
          ['3. Pass the quiz', 'Real situations, not trivia. 70% completes the lesson, and you can retry.'],
          ['4. Do the assignment', 'Real work at the end of each module. This is where the learning sticks.'],
        ].map(([title, body]) => (
          <li key={title} className="tcard"><h3 className="tcard-title">{title}</h3><p className="tcard-desc lc-noclamp">{body}</p></li>
        ))}
      </ul>
      </section>

      <section className="dsec lc-sec">
      <h2 className="t-section">How long does it take?</h2>
      <p className="t-body lc-prose">
        Lessons take {hours(t.lessons)} and assignments {hours(t.assignments)}, so plan on {hours(t.lessons + t.assignments)} in total.
        Go at your own pace. Two or three short sessions a week works well.
      </p>
      </section>

      <section className="dsec lc-sec">
      <h2 className="t-section">What you need</h2>
      <ul className="t-body lc-prose lc-list">
        <li>A computer with a terminal and a code editor.</li>
        <li>A Claude account that can use Claude Code. Module 2 shows the options.</li>
        <li>A small project to practice on. We provide two in the <code>starters</code> folder of the academy repository, and each assignment links to the one it needs.</li>
      </ul>
      </section>

      <section className="dsec lc-sec">
      <h2 className="t-section">What the levels mean</h2>
      <ul className="tcards lc-four">
        {LEVELS.map(([name, desc]) => (
          <li key={name} className="tcard"><div className="tcard-top"><Badge tone="accent">{name}</Badge></div><p className="tcard-desc lc-noclamp">{desc}</p></li>
        ))}
      </ul>
      </section>

      <p className="t-meta lc-p0">Stuck on a word? Open the <a className="lc-inline" href={href('glossary')}>Glossary</a>, it lists every term in plain language.</p>
    </div>
  );
}

const KINDS: Record<string, string> = { all: 'All', concept: 'Ideas', command: 'Commands', config: 'Settings', workflow: 'Workflows' };

export function GlossaryPage() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return conceptList.filter((c) => {
      if (kind !== 'all' && (c.kind ?? 'concept') !== kind) return false;
      return !s || c.name.toLowerCase().includes(s) || c.what.toLowerCase().includes(s);
    });
  }, [q, kind]);
  return (
    <div className="stack page-gap">
      <PageHead kicker="Glossary" title="Every term, in plain language">
        {conceptList.length} terms used in the lessons. Click one for a full explanation with an example.
      </PageHead>
      <section className="lc-catalog" aria-label="Terms">
        <div className="lc-toolbar">
          <input
            className="search catq"
            type="search"
            placeholder="Search terms, for example context or hook"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search glossary"
          />
          <div className="lc-chips" role="group" aria-label="Kind">
            {Object.entries(KINDS).map(([k, v]) => (
              <button key={k} type="button" className="lc-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{v}</button>
            ))}
          </div>
        </div>
        {list.length === 0 && <EmptyState title="No terms match. Try a shorter word." />}
        {list.length > 0 && (
          <ul className="tcards">
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" className="tcard lc-term" onClick={() => showConcept(c.id)}>
                  <div className="tcard-top"><h3 className="tcard-title" title={c.name}>{c.name}</h3><span className="badge">{c.kind ?? 'concept'}</span></div>
                  <div className="tcard-desc lc-rich"><Rich md={c.what} /></div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
