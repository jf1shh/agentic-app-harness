// Dependency-free computation behind the "Try to break it" page. Shared by
// generate-break-it.mjs (writes the committed files) and breakIt.test.ts
// (recomputes them and fails on drift), so the page cannot show a bug, a
// verdict or a rule that differs from the harness's own.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GATES, applyEdit, invocations } from '../../../scripts/seeded-bug-benchmark.mjs';
import { SEEDS } from '../../../scripts/seeded-bugs.catalog.mjs';
import { GUARDRAILS } from '../../../scripts/harness-status.mjs';

/** One seed plants a key-shaped string; the committed page data must not carry it. */
export const maskCredentials = (text) => text.replace(/AKIA[0-9A-Z]{16}/g, `AKIA${'•'.repeat(16)}`);

/** The whole lines an edit removes and adds, without the unchanged lines around them. */
export function changedLines(before, after) {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a.at(start) === b.at(start)) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  return { removed: a.slice(start, a.length - end), added: b.slice(start, b.length - end) };
}

export function computeBreakItData(repoRoot) {
  const results = JSON.parse(readFileSync(join(repoRoot, 'docs/seeded-bug-benchmark.json'), 'utf8'));
  const inRepo = (path) => existsSync(join(repoRoot, path));

  const bugs = results.seeds.map((row) => {
    const seed = SEEDS.find((s) => s.id === row.id);
    if (!seed) throw new Error(`${row.id} has a result but is not in the seed catalog`);
    const edits = seed.edits.map((edit) => {
      const before = readFileSync(join(repoRoot, edit.file), 'utf8');
      const { removed, added } = changedLines(before, applyEdit(before, edit));
      return { file: edit.file, removed: removed.map(maskCredentials), added: added.map(maskCredentials) };
    });
    const checks = GATES.map((gate) => {
      const keys = invocations(gate, seed, inRepo).map((i) => i.key).filter((k) => !results.baselineRed.includes(k));
      const output = keys.map((k) => row.evidence[k]).find(Boolean);
      const status = row.caughtBy.includes(gate.id) ? 'blocked' : keys.length ? 'passed' : 'not-run';
      return { id: gate.id, status, ...(output ? { output: maskCredentials(output) } : {}) };
    });
    return {
      id: row.id,
      target: seed.edits[0].file.match(/^projects\/([^/]+)\//)?.[1] ?? 'harness',
      outcome: row.outcome,
      ...(row.category === 'guardrail' ? { ruleId: row.id.replace(/^guardrail-/, '') } : {}),
      edits,
      checks,
    };
  });

  const harnessGates = new Set(GATES.filter((g) => g.tier === 'harness').map((g) => g.id));
  return {
    commit: results.commit.slice(0, 7),
    caughtByHarnessAlone: results.seeds.filter((r) => r.caughtBy.some((g) => harnessGates.has(g))).length,
    bugs,
  };
}

/** One bug per line, so a diff shows which bug changed. */
export function renderBreakItJson({ bugs, ...rest }) {
  const head = Object.entries(rest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('');
  return `{\n${head}  "bugs": [\n${bugs.map((b) => `    ${JSON.stringify(b)}`).join(',\n')}\n  ]\n}\n`;
}

/** The real guardrail predicates as browser-safe source; harness-status.mjs itself needs node:fs. */
export function renderLineRules() {
  const rules = GUARDRAILS.map((g) => `  {
    id: ${JSON.stringify(g.id)},
    label: ${JSON.stringify(g.label)},
    why: ${JSON.stringify(g.why)},
    exts: ${JSON.stringify(g.exts)},
    test: ${g.test.toString()},
  },`);
  return `// GENERATED FILE: do not hand-edit. Regenerate with: npm run generate:break-it
// Copied from GUARDRAILS in scripts/harness-status.mjs; breakIt.test.ts fails on drift.
export const LINE_RULES = [
${rules.join('\n')}
];
`;
}
