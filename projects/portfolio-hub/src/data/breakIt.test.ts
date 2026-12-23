import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedLines, computeBreakItData, maskCredentials, renderBreakItJson, renderLineRules } from '../../scripts/breakItCompute.mjs';
import { BreakItDataSchema } from '../schemas';
import { BREAK_IT, bugFromHash, rulesBrokenBy } from './breakIt';
import { BUG_COPY, CHECK_COPY } from './breakItCopy';
import { LINE_RULES } from './lineRules.generated.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..', '..', '..', '..');
const REGENERATE = 'out of date: run npm run generate:break-it in projects/portfolio-hub';

describe('Try to break it: generated data', () => {
  it('Given the real benchmark, catalog and guardrails, When the page data is recomputed, Then the committed files match', () => {
    const json = readFileSync(join(HERE, 'breakIt.generated.json'), 'utf8');
    const rules = readFileSync(join(HERE, 'lineRules.generated.mjs'), 'utf8');
    expect(json, REGENERATE).toBe(renderBreakItJson(computeBreakItData(REPO_ROOT)));
    expect(rules, REGENERATE).toBe(renderLineRules());
  });

  it('Given the benchmark summary, When the page counts its bugs, Then the totals agree', () => {
    const { summary } = JSON.parse(readFileSync(join(REPO_ROOT, 'docs/seeded-bug-benchmark.json'), 'utf8'));
    expect(BREAK_IT.bugs).toHaveLength(summary.seeds);
    expect(BREAK_IT.bugs.filter((b) => b.outcome === 'caught')).toHaveLength(summary.caught);
    expect(BREAK_IT.caughtByHarnessAlone).toBe(Math.round((summary.harnessTierCatchRate * summary.measured) / 100));
  });

  it('Given each bug, When its checks are read, Then a blocked check exists exactly when the bug was caught', () => {
    for (const bug of BREAK_IT.bugs) {
      expect(bug.checks.some((c) => c.status === 'blocked'), bug.id).toBe(bug.outcome === 'caught');
    }
  });

  it('Given a caught bug whose blocking check is removed, When it is parsed, Then the contract rejects it', () => {
    const bug = BREAK_IT.bugs[0];
    const forged = { ...bug, checks: bug.checks.map((c) => ({ ...c, status: 'passed' })) };
    expect(BreakItDataSchema.safeParse({ ...BREAK_IT, bugs: [forged] }).success).toBe(false);
  });

  it('Given the seed that plants a credential, When the page data ships, Then no key-shaped string is in it', () => {
    expect(JSON.stringify(BREAK_IT)).not.toMatch(/AKIA[0-9A-Z]{16}/);
    expect(maskCredentials(`id ${'AKIA'}${'A'.repeat(16)} end`)).toBe(`id AKIA${'•'.repeat(16)} end`);
  });

  it('Given an edit inside a longer file, When its changed lines are computed, Then only whole changed lines are returned', () => {
    expect(changedLines('a\nb = 1\nc', 'a\nb = 2\nc')).toEqual({ removed: ['b = 1'], added: ['b = 2'] });
    expect(changedLines('a\nb\nb\nc', 'a\nb\nc')).toEqual({ removed: ['b'], added: [] });
  });
});

describe('Try to break it: wording', () => {
  it('Given every bug and check, When its wording is looked up, Then each has some and none is left over', () => {
    expect(Object.keys(BUG_COPY).sort()).toEqual(BREAK_IT.bugs.map((b) => b.id).sort());
    expect(Object.keys(CHECK_COPY).sort()).toEqual(BREAK_IT.bugs[0].checks.map((c) => c.id).sort());
  });

  it('Given the bugs, When their miss notes are read, Then only the ones that got through have one', () => {
    for (const bug of BREAK_IT.bugs) {
      expect(Boolean(BUG_COPY[bug.id].missNote), bug.id).toBe(bug.outcome !== 'caught');
    }
  });

  it('Given the line-rules description, When it states how many patterns there are, Then it is the real number', () => {
    expect(CHECK_COPY['harness-status-gate'].what).toContain(` ${LINE_RULES.length} `);
  });
});

describe('Try to break it: live line rules', () => {
  const ruleBugs = BREAK_IT.bugs.filter((b) => b.ruleId);

  it('Given every line rule, When the planted bugs are listed, Then each rule has one', () => {
    expect(ruleBugs.map((b) => b.ruleId).sort()).toEqual(LINE_RULES.map((r) => r.id).sort());
  });

  it.each(ruleBugs.map((b) => [b.id, b] as const))('Given %s, When its lines are checked in the browser, Then the planted line trips its own rule and the original does not', (_id, bug) => {
    const { removed, added } = bug.edits[0];
    expect(rulesBrokenBy(added.join('\n')).map((r) => r.id)).toContain(bug.ruleId);
    expect(rulesBrokenBy(removed.join('\n')).map((r) => r.id)).not.toContain(bug.ruleId);
  });

  it('Given ordinary or empty text, When it is checked, Then no rule fires', () => {
    expect(rulesBrokenBy('')).toEqual([]);
    expect(rulesBrokenBy("const total = 1 + 1;\nexpect(total).toBe(2);")).toEqual([]);
  });

  it('Given a bad line below a good one, When both are checked, Then the rule still fires', () => {
    expect(rulesBrokenBy('const a = 1;\nconst b = a as any;').map((r) => r.id)).toEqual(['explicit-any']);
  });
});

describe('Try to break it: links to one bug', () => {
  it('Given a bug id in the address, When the page opens, Then that bug is selected', () => {
    expect(bugFromHash('#lesson-committed-credential').id).toBe('lesson-committed-credential');
  });

  it('Given an unknown, empty or malformed address, When the page opens, Then it falls back to the first bug', () => {
    for (const hash of ['', '#', '#nope', '#%E0%A4%A']) expect(bugFromHash(hash)).toBe(BREAK_IT.bugs[0]);
  });
});
