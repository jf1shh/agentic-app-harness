import React, { useState } from 'react';
import { BREAK_IT, rulesBrokenBy } from '../data/breakIt';
import { BUG_COPY } from '../data/breakItCopy';
import { LINE_RULES } from '../data/lineRules.generated.mjs';

const EXAMPLE_IDS = ['guardrail-unpinned-deps', 'guardrail-no-op-assertion', 'guardrail-viewport-no-zoom', 'guardrail-explicit-any'];
const EXAMPLES = BREAK_IT.bugs
  .filter((b) => EXAMPLE_IDS.includes(b.id))
  .sort((a, b) => EXAMPLE_IDS.indexOf(a.id) - EXAMPLE_IDS.indexOf(b.id))
  .map((b) => ({ id: b.id, title: BUG_COPY[b.id].title, line: b.edits[0].added.join('\n').trim() }));

export const LineTester: React.FC = () => {
  const [text, setText] = useState(EXAMPLES[0].line);
  const broken = rulesBrokenBy(text);

  return (
    <section aria-labelledby="tester-heading" className="glass-panel bi-panel">
      <h2 id="tester-heading" className="font-display bi-h2">Write your own bad line</h2>
      <p className="bi-muted">
        These are the harness&apos;s {LINE_RULES.length} real line rules, running live in your browser. Delete the
        {' '}<code>^</code> below and watch the line pass. Nothing you type is stored or sent.
      </p>
      <label htmlFor="line-input" className="bi-label">Your code</label>
      <textarea
        id="line-input"
        className="bi-code bi-input"
        rows={3}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="bi-row" role="group" aria-label="Load an example">
        {EXAMPLES.map((ex) => (
          <button key={ex.id} type="button" className="bi-pill" onClick={() => setText(ex.line)}>{ex.title}</button>
        ))}
      </div>
      <div role="status" className="bi-tester-result">
        {broken.length === 0 ? (
          <p>{text.trim() ? 'No line rule matches. The other checks would still have to pass.' : 'Type a line of code to check it.'}</p>
        ) : (
          broken.map((rule) => (
            <div key={rule.id}>
              <p><strong className="bi-good">Blocked</strong> by <code>{rule.id}</code></p>
              <p className="bi-muted">{rule.why}</p>
              <p className="bi-muted">The harness applies this rule to {rule.exts.join(', ')} files.</p>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
