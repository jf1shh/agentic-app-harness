import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { BREAK_IT, bugFromHash } from '../data/breakIt';
import { BUG_COPY } from '../data/breakItCopy';
import { PROJECTS_DATA } from '../data/projectsData';
import type { BreakItBug } from '../schemas';
import { BugRun } from './BugRun';
import { LineTester } from './LineTester';

const { bugs } = BREAK_IT;
const missed = bugs.filter((b) => b.outcome !== 'caught').length;
const caught = bugs.length - missed;
const ruleBugs = bugs.filter((b) => b.ruleId).length;
const checkCount = bugs[0].checks.length;

const targetName = (id: string) =>
  PROJECTS_DATA.find((p) => p.id === id)?.name ?? (id === 'harness' ? 'The harness itself' : 'This website');

const FILTERS: { id: string; label: string; match: (b: BreakItBug) => boolean }[] = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'missed', label: 'Got through', match: (b) => b.outcome !== 'caught' },
  ...[...new Set(bugs.map((b) => b.target))].map((t) => ({
    id: t, label: targetName(t), match: (b: BreakItBug) => b.target === t,
  })),
];

export const BreakItPage: React.FC = () => {
  const [bug, setBug] = useState(() => bugFromHash(window.location.hash));
  const [filterId, setFilterId] = useState('all');
  const runRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onHashChange = () => {
      setBug(bugFromHash(window.location.hash));
      // On a phone the bug sits below the list, so bring it into view.
      const top = runRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0 || top > window.innerHeight / 2) runRef.current?.scrollIntoView();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const shown = bugs.filter((FILTERS.find((f) => f.id === filterId) ?? FILTERS[0]).match);
  const goToNext = () => {
    window.location.hash = shown[(shown.indexOf(bug) + 1) % shown.length].id;
    runRef.current?.focus();
  };

  return (
    <main className="bi-page">
      <a href={import.meta.env.BASE_URL} className="bi-back"><ArrowLeft size={16} aria-hidden="true" /> Agentic App Harness</a>
      <h1 className="font-display">Try to break it</h1>
      <p className="bi-lead">
        AI agents write the code in this project, and a set of checks decides what gets in. To test the checks,
        we put {bugs.length} known bugs back into the code, one at a time.{' '}
        <strong className="bi-good">{caught} were blocked.</strong>{' '}
        <strong className="bi-bad">{missed} got through.</strong> Pick one and plant it.
      </p>

      <div className="bi-row" role="group" aria-label="Filter bugs">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="bi-pill" aria-pressed={f.id === filterId} onClick={() => setFilterId(f.id)}>
            {f.label} ({bugs.filter(f.match).length})
          </button>
        ))}
      </div>

      <div className="bi-columns">
        <nav aria-label="Bugs" className="bi-list">
          {shown.map((b) => (
            <a key={b.id} href={`#${b.id}`} aria-current={b === bug ? 'true' : undefined}>{BUG_COPY[b.id].title}</a>
          ))}
        </nav>
        <section ref={runRef} tabIndex={-1} aria-labelledby="bug-heading" className="glass-panel bi-panel">
          <BugRun key={bug.id} bug={bug} targetName={targetName(bug.target)} onNext={goToNext} />
        </section>
      </div>

      <LineTester />

      <section aria-labelledby="limits-heading" className="bi-limits">
        <h2 id="limits-heading" className="font-display bi-h2">What this does not prove</h2>
        <ul>
          <li>These are bugs we already knew about. The result says nothing about bugs nobody has found yet.</li>
          <li>{ruleBugs} of the {bugs.length} are the exact patterns the line rules were written to catch, so blocking them is expected.</li>
          <li>The harness&apos;s own scripts caught {BREAK_IT.caughtByHarnessAlone}. The other {caught - BREAK_IT.caughtByHarnessAlone} blocked bugs were stopped only by an app&apos;s type check or unit tests.</li>
          <li>The benchmark ran {checkCount} checks. It did not run code style checks, production builds or browser tests, which every app also has to pass.</li>
        </ul>
        <p><a href="https://github.com/jf1shh/agentic-app-harness/blob/master/docs/seeded-bug-benchmark.md">How the benchmark works</a></p>
      </section>
    </main>
  );
};
