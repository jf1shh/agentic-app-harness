#!/usr/bin/env node
// Self-test for pr-check.mjs: the plan matches what the SDD Sentinel actually
// runs (so the local run cannot drift from CI), and only a blocking failure
// sets the exit code.
//
// Zero dependencies; run with:
//   node scripts/pr-check.test.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PR_CHECKS, buildPlan, diffShapedScriptsIn, exitCodeFor } from './pr-check.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else { console.error(`✗ ${label}`); failures += 1; }
};

/* ---- the plan matches the Sentinel --------------------------------------- */

{
  // Given the checked-in SDD Sentinel workflow
  const workflow = readFileSync(join(repoRoot, '.github', 'workflows', 'sdd-sentinel.yml'), 'utf8');
  // When its diff-shaped scripts are read
  const ci = diffShapedScriptsIn(workflow);
  const local = PR_CHECKS.map((c) => c.script);
  // Then pr-check runs exactly those scripts, in the same order
  ok(ci.length > 0, 'Given the Sentinel, When parsed, Then it has diff-shaped checks');
  ok(JSON.stringify(ci) === JSON.stringify(local), `Given the Sentinel, When compared, Then pr-check runs the same checks (CI: ${ci.join(', ')})`);

  // And a check is blocking locally exactly when CI does not mark it continue-on-error
  for (const c of PR_CHECKS) {
    const step = workflow.split(/\n\s*- name:/).find((s) => s.includes(`scripts/${c.script} --base`));
    const sensorInCi = /continue-on-error:\s*true/.test(step ?? '');
    ok(c.blocking === !sensorInCi, `Given ${c.script}, When compared, Then blocking=${c.blocking} matches CI`);
  }
}

{
  // Given a workflow with one diff-shaped step and one plain step
  const text = 'run: node ./scripts/a.mjs --base origin/${{ github.base_ref }} --head HEAD\nrun: node ./scripts/b.mjs';
  // Then only the diff-shaped one is read
  ok(JSON.stringify(diffShapedScriptsIn(text)) === JSON.stringify(['a.mjs']), 'Given a mixed workflow, When parsed, Then only --base steps are read');
}

/* ---- buildPlan ----------------------------------------------------------- */

{
  const plan = buildPlan({ base: 'origin/x', head: 'abc' });
  ok(plan.length === PR_CHECKS.length, 'Given the checks, When planned, Then one command per check');
  ok(plan.every((p) => p.args.join(' ').endsWith('--base origin/x --head abc')), 'Given base/head, When planned, Then every command carries them');
}

/* ---- exitCodeFor --------------------------------------------------------- */

ok(exitCodeFor([{ blocking: true, code: 0 }, { blocking: false, code: 1 }]) === 0, 'Given only a sensor failed, When scored, Then exit code is 0');
ok(exitCodeFor([{ blocking: true, code: 1 }, { blocking: false, code: 0 }]) === 1, 'Given a blocking check failed, When scored, Then exit code is 1');

if (failures > 0) {
  console.error(`\n${failures} pr-check check(s) failed.`);
  process.exit(1);
}
console.log('\npr-check self-test passed.');
