#!/usr/bin/env node
// Self-test for harness-doctor.mjs — proves the doctor reports correctly
// when checks pass and fail, supports all output modes, and exits with the
// right code. Zero dependencies; run with:
//   node scripts/harness-doctor.test.mjs

import { runCheck, runAllChecks, generateReport, generateJsonReport, main } from './harness-doctor.mjs';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

let failures = 0;
const pass = (msg) => console.log(`\u2713 ${msg}`);
const fail = (msg) => { console.error(`\u2717 ${msg}`); failures++; };

// ---------------------------------------------------------------------------
// 1. Unit: generateReport with all-passing checks
// ---------------------------------------------------------------------------
{
  const results = [
    { id: 'a', label: 'check A', passed: true, summary: 'all good', exitCode: 0, stderr: '', timedOut: false },
    { id: 'b', label: 'check B', passed: true, summary: 'also good', exitCode: 0, stderr: '', timedOut: false },
  ];
  const { allGreen, lines } = generateReport(results, {});
  if (!allGreen) fail('generateReport: all-passing checks should report allGreen=true');
  else pass('generateReport: allGreen=true when all checks pass');
  if (lines.join('').includes('All 2 checks passed')) pass('generateReport: summary line names correct count');
  else fail('generateReport: missing "All 2 checks passed" summary');
}

// ---------------------------------------------------------------------------
// 2. Unit: generateReport with one failed check
// ---------------------------------------------------------------------------
{
  const results = [
    { id: 'a', label: 'check A', passed: true, summary: 'ok', exitCode: 0, stderr: '', timedOut: false },
    { id: 'b', label: 'check B', passed: false, summary: 'broken', exitCode: 1, stderr: 'ERR: something wrong', timedOut: false },
  ];
  const { allGreen, lines } = generateReport(results, {});
  if (allGreen) fail('generateReport: one-failing check should report allGreen=false');
  else pass('generateReport: allGreen=false when a check fails');
  if (lines.join('').includes('1/2 checks failed')) pass('generateReport: failure count correct');
  else fail('generateReport: missing "1/2 checks failed" summary');
}

// ---------------------------------------------------------------------------
// 3. Unit: generateReport with --fix-hints shows fix text
// ---------------------------------------------------------------------------
{
  const results = [
    { id: 'doc-claims', label: 'doc claims', passed: false, summary: 'mismatch', exitCode: 1,
      stderr: 'Mismatch...', timedOut: false },
  ];
  const { allGreen, lines } = generateReport(results, { fixHints: true });
  const joined = lines.join('');
  if (!joined.includes('Fix:')) fail('generateReport --fix-hints: should include "Fix:" lines');
  else pass('generateReport --fix-hints: includes fix prescriptions');
  if (joined.includes('Fix: Unknown')) fail('generateReport --fix-hints: should resolve fix from CHECKS registry');
  else pass('generateReport --fix-hints: resolves fix text from registry');
}

// ---------------------------------------------------------------------------
// 4. Unit: generateReport --quiet produces no output lines
// ---------------------------------------------------------------------------
{
  const results = [
    { id: 'a', label: 'check A', passed: true, summary: 'ok', exitCode: 0, stderr: '', timedOut: false },
  ];
  const { lines } = generateReport(results, { quiet: true });
  if (lines.length !== 0) fail('generateReport --quiet: should produce no output lines');
  else pass('generateReport --quiet: no output lines');
}

// ---------------------------------------------------------------------------
// 5. Unit: generateJsonReport
// ---------------------------------------------------------------------------
{
  const results = [
    { id: 'a', label: 'check A', passed: true, summary: 'ok', exitCode: 0, stderr: '', timedOut: false },
    { id: 'b', label: 'check B', passed: false, summary: 'bad', exitCode: 1, stderr: 'fail', timedOut: false },
  ];
  const json = generateJsonReport(results);
  if (json.length !== 2) fail('generateJsonReport: should return one entry per result');
  if (json[0].id !== 'a' || json[0].passed !== true) fail('generateJsonReport: first entry wrong');
  if (json[1].passed !== false) fail('generateJsonReport: second entry should be failed');
  // stderr should be omitted for empty string
  if (json[0].stderr !== undefined) fail('generateJsonReport: empty stderr should be undefined');
  if (json[1].stderr !== 'fail') fail('generateJsonReport: non-empty stderr preserved');
  else pass('generateJsonReport: correct shape, empty stderr omitted');
}

// ---------------------------------------------------------------------------
// 6. Integration: run on a fixture that always passes
// ---------------------------------------------------------------------------
{
  const result = runCheck({
    id: 'always-passes',
    label: 'fixture',
    cmd: 'node',
    args: ['-e', 'console.log("ok"); process.exit(0)'],
    extractSummary(stdout) { const m = stdout.match(/ok/); return m ? 'fixture passed' : null; },
  }, { timeoutMs: 3000 });
  if (!result.passed) fail(`runCheck: fixture that exits 0 should pass (got exit ${result.exitCode})`);
  if (result.summary !== 'fixture passed') fail(`runCheck: summary should be extracted (got "${result.summary}")`);
  else pass('runCheck: passes on exit-0 fixture, extracts summary');
}

// ---------------------------------------------------------------------------
// 7. Integration: run on a fixture that always fails
// ---------------------------------------------------------------------------
{
  const result = runCheck({
    id: 'always-fails',
    label: 'fixture',
    cmd: 'node',
    args: ['-e', 'console.error("boom"); process.exit(3)'],
    extractSummary(stdout) { return null; },
  }, { timeoutMs: 3000 });
  if (result.passed) fail('runCheck: fixture that exits 3 should fail');
  if (result.exitCode !== 3) fail(`runCheck: should capture exit code 3 (got ${result.exitCode})`);
  if (!result.stderr.includes('boom')) fail('runCheck: should capture stderr');
  else pass('runCheck: fails on non-zero exit, captures exitCode and stderr');
}

// ---------------------------------------------------------------------------
// 8. Integration: runAllChecks with mixed results
// ---------------------------------------------------------------------------
{
  const checks = [
    { id: 'a', label: 'pass', cmd: 'node', args: ['-e', 'process.exit(0)'], extractSummary() { return 'pass'; } },
    { id: 'b', label: 'fail', cmd: 'node', args: ['-e', 'process.exit(1)'], extractSummary() { return null; } },
  ];
  const results = runAllChecks(checks);
  if (results.length !== 2) fail('runAllChecks: should return all results');
  if (results[0].passed !== true) fail('runAllChecks: first check should pass');
  if (results[1].passed !== false) fail('runAllChecks: second check should fail');
  else pass('runAllChecks: returns correct pass/fail for mixed checks');
}

// ---------------------------------------------------------------------------
// 9-10. CLI path (main) against stub checks.
//
// These used to spawn the real doctor, which re-ran every real gate (about
// 22s, including a network audit) and then accepted any outcome because the
// result depended on the repo's state. Stub checks make the outcome known, so
// the exit code and the output can be asserted exactly.
// ---------------------------------------------------------------------------
const stub = (id, code, out = '') => ({
  id, label: id, cmd: 'node',
  args: ['-e', `console.log(${JSON.stringify(out)}); process.exit(${code})`],
  extractSummary(stdout) { return stdout || null; },
});
const runMain = (args, checks) => {
  let out = '';
  const code = main(args, { checks, write: (s) => { out += s; } });
  return { code, out };
};

{
  // Given every check passes, When the doctor runs, Then it exits 0 and says so.
  const green = runMain([], [stub('a', 0, 'fine'), stub('b', 0, 'fine')]);
  if (green.code === 0 && green.out.includes('All 2 checks passed')) pass('main: exits 0 and reports "All 2 checks passed" when every check passes');
  else fail(`main: all-green run should exit 0 with "All 2 checks passed" (exit ${green.code}, output "${green.out.slice(0, 200)}")`);

  // Given one check fails, When the doctor runs, Then it exits 1 and counts it.
  const red = runMain([], [stub('a', 0, 'fine'), stub('b', 2, 'broken')]);
  if (red.code === 1 && red.out.includes('1/2 checks failed')) pass('main: exits 1 and reports "1/2 checks failed" when a check fails');
  else fail(`main: one failing check should exit 1 with "1/2 checks failed" (exit ${red.code})`);

  // Given --quiet, When a check fails, Then nothing is printed but the exit code still says so.
  const quiet = runMain(['--quiet'], [stub('b', 2, 'broken')]);
  if (quiet.code === 1 && quiet.out === '') pass('main --quiet: no output, exit code still 1');
  else fail(`main --quiet: expected exit 1 and no output (exit ${quiet.code}, output "${quiet.out.slice(0, 80)}")`);
}

{
  // Given --json, When a check fails, Then stdout is a JSON array carrying each result.
  const { code, out } = runMain(['--json'], [stub('a', 0, 'fine'), stub('b', 2, 'broken')]);
  let parsed = null;
  try { parsed = JSON.parse(out); } catch { /* reported below */ }
  if (
    code === 1 && Array.isArray(parsed) && parsed.length === 2 &&
    parsed[0].id === 'a' && parsed[0].passed === true &&
    parsed[1].id === 'b' && parsed[1].passed === false && parsed[1].exitCode === 2
  ) pass('main --json: valid JSON array with per-check id, passed and exitCode; exit code 1');
  else fail(`main --json: unexpected result (exit ${code}, output "${out.slice(0, 200)}")`);
}

// ---------------------------------------------------------------------------
// 11. Timeout handling: a killed check says it timed out, and nothing else.
// ---------------------------------------------------------------------------
{
  // Given a check that outlives its timeout and has printed nothing,
  // When it is killed, Then the summary names the timeout — not whatever
  // extractSummary makes of empty stdout. The real case: the security smoke
  // was killed at 10s and reported as "audit skipped (no package.json)".
  const result = runCheck({
    id: 'timeout-test',
    label: 'timeout',
    cmd: 'node',
    args: ['-e', 'setTimeout(() => {}, 10000)'], // sleeps 10s
    extractSummary(stdout) { return stdout ? 'ran' : 'audit skipped (no package.json)'; },
  }, { timeoutMs: 500 });
  if (result.timedOut && !result.passed) pass('runCheck: marks timedOut=true and fails on timeout');
  else fail(`runCheck: a check killed by its timeout must be timedOut and failed (timedOut=${result.timedOut}, passed=${result.passed})`);
  if (result.summary === 'timed out after 0.5s') pass('runCheck: a timed-out check is summarised as a timeout');
  else fail(`runCheck: timeout summary should be "timed out after 0.5s" (got "${result.summary}")`);
}

{
  // Given a check that declares its own timeout, When run under a shorter
  // default, Then its own timeout wins (the security smoke needs longer than
  // the fast gates do).
  const result = runCheck({
    id: 'own-timeout',
    label: 'own timeout',
    cmd: 'node',
    args: ['-e', 'setTimeout(() => { console.log("done"); }, 1200)'],
    timeoutMs: 5000,
    extractSummary(stdout) { return stdout; },
  }, { timeoutMs: 300 });
  if (result.passed && result.summary === 'done') pass("runCheck: a check's own timeoutMs overrides the default");
  else fail(`runCheck: per-check timeoutMs should override the default (passed=${result.passed}, timedOut=${result.timedOut})`);
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exit(1);
}
console.log(`\nAll harness-doctor tests passed.`);