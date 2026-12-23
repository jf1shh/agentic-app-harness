import React, { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BREAK_IT, bugFromHash } from '../data/breakIt';
import { BUG_COPY } from '../data/breakItCopy';
import { PROJECTS_DATA } from '../data/projectsData';
import type { BreakItBug } from '../schemas';
import { initialTheme, rememberTheme } from '../utils/theme';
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
  const [theme, setTheme] = useState(initialTheme);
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const shown = bugs.filter((FILTERS.find((f) => f.id === filterId) ?? FILTERS[0]).match);
  const goToNext = () => {
    window.location.hash = shown[(shown.indexOf(bug) + 1) % shown.length].id;
    runRef.current?.focus();
  };

  return (
    <>
    <header className="bi-nav">
      <a className="bi-mark" href="/" aria-label="Jared Fisher, portfolio home">JF<span>_</span></a>
      <nav aria-label="Site">
        <a href={import.meta.env.BASE_URL}>Agentic App Harness</a>
        <a href="https://github.com/jf1shh/agentic-app-harness">GitHub</a>
      </nav>
      <button
        type="button"
        className="bi-theme"
        aria-label={`Switch to ${nextTheme === 'light' ? 'day' : 'night'} mode`}
        onClick={() => { rememberTheme(nextTheme); setTheme(nextTheme); }}
      >
        {theme === 'dark' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
      </button>
    </header>
    <main className="bi-page">
      <div className="bi-hero">
        <div>
          <p className="bi-eyebrow">Agentic App Harness // bug lab</p>
          <h1>Try to <span>break it</span></h1>
          <p className="bi-lead">
            AI agents write the code in this project. A set of checks decides what gets in. To test those checks,
            I put {bugs.length} known bugs back into the code, one at a time.
          </p>
          <dl className="bi-counters">
            <div><dt>blocked</dt><dd className="bi-good">{caught}</dd></div>
            <div><dt>got through</dt><dd className="bi-bad">{missed}</dd></div>
            <div><dt>checks</dt><dd>{checkCount}</dd></div>
          </dl>
        </div>
        {/* A picture of the result that also works with a mouse. The list below is the accessible control. */}
        <div className="bi-wall" aria-hidden="true">
          {bugs.map((b) => (
            <a key={b.id} href={`#${b.id}`} tabIndex={-1} title={BUG_COPY[b.id].title} data-outcome={b.outcome} data-on={b === bug || undefined} />
          ))}
        </div>
      </div>

      <p className="bi-eyebrow bi-section">Pick one // plant it</p>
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
        <section ref={runRef} tabIndex={-1} aria-labelledby="bug-heading" className="bi-panel">
          <BugRun key={bug.id} bug={bug} targetName={targetName(bug.target)} onNext={goToNext} />
        </section>
      </div>

      <LineTester />

      <section aria-labelledby="limits-heading" className="bi-limits">
        <h2 id="limits-heading" className="bi-h2">What this does not prove</h2>
        <ul>
          <li>These are bugs I already knew about. The result says nothing about bugs nobody has found yet.</li>
          <li>{ruleBugs} of the {bugs.length} are the exact patterns the line rules were written to catch, so blocking them is expected.</li>
          <li>The harness&apos;s own scripts caught {BREAK_IT.caughtByHarnessAlone}. The other {caught - BREAK_IT.caughtByHarnessAlone} blocked bugs were stopped only by an app&apos;s type check or unit tests.</li>
          <li>The benchmark ran {checkCount} checks. It did not run code style checks, production builds or browser tests, which every app also has to pass.</li>
        </ul>
        <p><a href="https://github.com/jf1shh/agentic-app-harness/blob/master/docs/seeded-bug-benchmark.md">How the benchmark works</a></p>
      </section>
    </main>
    <footer className="bi-footer">Built by <a href="/">Jared Fisher</a> with AI coding agents.</footer>
    </>
  );
};
