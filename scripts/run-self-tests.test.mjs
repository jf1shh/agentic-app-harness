#!/usr/bin/env node
// Self-test for run-self-tests.mjs: the file selection, the summary, and an
// end-to-end run against a fixture directory holding a passing, a failing and
// a hanging self-test (so a stall is proven to be reported, not waited on).
//
// Zero dependencies; run with:
//   node scripts/run-self-tests.test.mjs

import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectSelfTests, summarize } from './run-self-tests.mjs';

const runner = join(dirname(fileURLToPath(import.meta.url)), 'run-self-tests.mjs');

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else { console.error(`✗ ${label}`); failures += 1; }
};

/* ---- selectSelfTests ----------------------------------------------------- */

{
  // Given a scripts directory listing with tests, sources and fixtures
  const names = ['b.test.mjs', 'b.mjs', 'a.test.mjs', 'fixtures', 'c.test.ts'];
  // When the self-tests are selected
  const picked = selectSelfTests(names);
  // Then only *.test.mjs files are kept, sorted
  ok(JSON.stringify(picked) === JSON.stringify(['a.test.mjs', 'b.test.mjs']), 'Given a mixed listing, When selected, Then only sorted *.test.mjs remain');
  ok(JSON.stringify(selectSelfTests(names, 'b')) === JSON.stringify(['b.test.mjs']), 'Given --only b, When selected, Then only matching files remain');
}

/* ---- summarize ----------------------------------------------------------- */

{
  const all = summarize([{ status: 'pass' }, { status: 'pass' }]);
  ok(all.exitCode === 0 && all.passed === 2, 'Given every file passed, When summarized, Then exit code is 0');
  const mixed = summarize([{ status: 'pass' }, { status: 'fail' }, { status: 'timeout' }]);
  ok(mixed.exitCode === 1 && mixed.failed === 1 && mixed.timedOut === 1, 'Given a failure and a timeout, When summarized, Then both are counted and exit code is 1');
  ok(summarize([]).exitCode === 1, 'Given no files ran, When summarized, Then exit code is 1 (nothing run is not a pass)');
}

/* ---- end to end against a fixture directory ------------------------------ */

const root = mkdtempSync(join(tmpdir(), 'run-self-tests-'));
try {
  const dir = join(root, 'scripts');
  mkdirSync(dir);
  writeFileSync(join(dir, 'pass.test.mjs'), "console.log('fine');");
  writeFileSync(join(dir, 'fail.test.mjs'), "console.error('MARKER-broken'); process.exit(1);");
  writeFileSync(join(dir, 'hang.test.mjs'), 'setInterval(() => {}, 1000);');

  // Given one passing, one failing and one hanging self-test
  // When the runner runs them with a 2s limit
  const run = spawnSync(process.execPath, [runner, '--dir', dir, '--timeout', '2'], { encoding: 'utf8', timeout: 30_000 });
  // Then it exits 1, prints the failing file's output, and reports the hang as a timeout
  ok(run.status === 1, 'Given a failing and a hanging test, When run, Then the runner exits 1');
  ok(run.stdout.includes('MARKER-broken'), 'Given a failing test, When run, Then its output is printed');
  ok(/1\/3 passed, 1 failed, 1 timed out/.test(run.stdout), 'Given the three fixtures, When run, Then the summary counts pass/fail/timeout');

  // Given only the passing test is selected
  const onlyPass = spawnSync(process.execPath, [runner, '--dir', dir, '--only', 'pass'], { encoding: 'utf8', timeout: 30_000 });
  // Then the runner exits 0
  ok(onlyPass.status === 0, 'Given --only pass, When run, Then the runner exits 0');

  // Given a filter that matches nothing
  const none = spawnSync(process.execPath, [runner, '--dir', dir, '--only', 'nope'], { encoding: 'utf8', timeout: 30_000 });
  // Then the runner exits 1 rather than reporting an empty pass
  ok(none.status === 1, 'Given --only matching nothing, When run, Then the runner exits 1');
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`\n${failures} run-self-tests check(s) failed.`);
  process.exit(1);
}
console.log('\nrun-self-tests self-test passed.');
