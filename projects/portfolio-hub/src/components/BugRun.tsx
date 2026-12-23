import React, { useEffect, useRef, useState } from 'react';
import { BREAK_IT, rulesBrokenBy } from '../data/breakIt';
import { BUG_COPY, CHECK_COPY } from '../data/breakItCopy';
import type { BreakItBug } from '../schemas';

const STEP_MS = 160;
const STATUS_TEXT = { blocked: 'Blocked it', passed: 'Saw nothing', 'not-run': 'Not needed here' } as const;
const RESULTS_URL = 'https://github.com/jf1shh/agentic-app-harness/blob/master/docs/seeded-bug-benchmark.md';

const listNames = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

interface BugRunProps {
  bug: BreakItBug;
  targetName: string;
  onNext: () => void;
}

/** One bug: its code change, then a replay of the checks that ran against it. */
export const BugRun: React.FC<BugRunProps> = ({ bug, targetName, onNext }) => {
  const [step, setStep] = useState<number | null>(null);
  const verdictRef = useRef<HTMLDivElement>(null);
  const total = bug.checks.length;
  const running = step !== null && step < total;
  const done = step !== null && step >= total;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setStep((s) => (s ?? 0) + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [running, step]);

  useEffect(() => {
    if (done) verdictRef.current?.scrollIntoView({ block: 'nearest' });
  }, [done]);

  const plant = () => {
    const skip = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStep(skip ? total : 0);
  };

  const copy = BUG_COPY[bug.id];
  const blockers = bug.checks.filter((c) => c.status === 'blocked');
  const liveRule = bug.ruleId
    ? rulesBrokenBy(bug.edits.flatMap((e) => e.added).join('\n')).find((r) => r.id === bug.ruleId)
    : undefined;

  return (
    <>
      <p className="bi-muted bi-target">{targetName}</p>
      <h2 id="bug-heading" className="bi-bug-title">{copy.title}</h2>
      <p className="bi-impact">{copy.impact}</p>

      {bug.edits.map((edit) => (
        <figure key={edit.file} className="bi-diff">
          <figcaption>{edit.file}</figcaption>
          <pre className="bi-code" tabIndex={0} role="region" aria-label={`Code change in ${edit.file}`}>
            {edit.removed.map((line, i) => <span key={`r${i}`} className="bi-line">- {line}{'\n'}</span>)}
            {edit.added.map((line, i) => <span key={`a${i}`} className="bi-line bi-line-planted">+ {line}{'\n'}</span>)}
          </pre>
        </figure>
      ))}

      <div className="bi-row">
        <button type="button" className="btn-primary" onClick={plant} disabled={running}>
          {running ? 'Checking' : done ? 'Replay' : 'Plant this bug'}
        </button>
        {done && <button type="button" className="btn-secondary" onClick={onNext}>Next bug</button>}
      </div>

      {step !== null && (
        <>
          <ol className="bi-checks" aria-label="Checks">
            {bug.checks.map((check, i) => {
              const status = i < step ? check.status : 'waiting';
              return (
                <li key={check.id} data-status={status}>
                  <span title={CHECK_COPY[check.id].what}>{CHECK_COPY[check.id].name}</span>
                  <span className="bi-check-status">{status === 'waiting' ? 'Waiting' : STATUS_TEXT[check.status]}</span>
                </li>
              );
            })}
          </ol>
          <div role="status" ref={verdictRef}>
            {done && (
              <div className="bi-verdict" data-outcome={bug.outcome}>
                <p className="font-display bi-verdict-word">{blockers.length ? 'Blocked' : 'Got through'}</p>
                {blockers.length ? (
                  <>
                    <p>
                      Stopped by {listNames(blockers.map((c) => CHECK_COPY[c.id].name))}.{' '}
                      {CHECK_COPY[blockers[0].id].what}
                    </p>
                    {liveRule ? (
                      <p><strong>Live:</strong> the <code>{liveRule.id}</code> rule just ran on the planted line in your browser and matched.</p>
                    ) : null}
                    {blockers.filter((c) => c.output).map((c) => (
                      <pre key={c.id} className="bi-code bi-output" tabIndex={0} role="region" aria-label={`Recorded output: ${CHECK_COPY[c.id].name}`}>{c.output}</pre>
                    ))}
                  </>
                ) : (
                  <p>{copy.missNote}</p>
                )}
                <p className="bi-muted">
                  Recorded result from the <a href={RESULTS_URL}>benchmark run</a> at commit {BREAK_IT.commit}.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
};
