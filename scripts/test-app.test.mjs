#!/usr/bin/env node
// Self-test for scripts/test-app.mjs's --changed diff-to-app mapping.
//
// `affectedApps` is the only pure logic in the gate worth unit-testing in
// isolation — everything else spawns real tools (npm, tsc, vitest, playwright).
// The mapping is where a wrong decision costs the most: a false skip lets an
// agent claim a green inner loop on an app that actually changed, and a false
// widen re-runs the whole monorepo for a one-app edit. Both are silent until
// they cost someone real time, so this is pinned down directly.
//
// Zero dependencies; run with:
//   node scripts/test-app.test.mjs

import { affectedApps, planBrowserSetup, summarizePlaywrightReport } from './test-app.mjs';
import { readFileSync } from 'node:fs';

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else {
    console.error(`✗ ${label}`);
    failures += 1;
  }
};

const APPS = [
  'elder-care-planner',
  'legal-financial-rag',
  'mood-diner',
  'portfolio-hub',
  'smart-recipe-app',
  'travel-packing-app',
];
const ALL = [...APPS].sort();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- the empty case -------------------------------------------------------- */

ok(eq(affectedApps([], APPS), []), 'an empty changed-file list affects no app');

/* ---- a file under one app --------------------------------------------------- */

ok(
  eq(affectedApps(['projects/mood-diner/src/app.tsx'], APPS), ['mood-diner']),
  'a file under one app affects only that app',
);

ok(
  eq(affectedApps(['projects/mood-diner'], APPS), ['mood-diner']),
  'the app directory itself, with no trailing slash, still maps to that app',
);

/* ---- prefix safety ---------------------------------------------------------- */

ok(
  eq(affectedApps(['projects/mood-diner-extra/file.ts'], APPS), ALL),
  'an unknown directory under projects/ is never misattributed to a prefix-sharing app; it widens to all apps',
);

/* ---- repo-wide paths (conservative default) -------------------------------- */

ok(
  eq(affectedApps(['package.json'], APPS), ALL),
  'a root-level file (package.json) affects every app',
);

ok(
  eq(affectedApps(['specs/mood-diner-spec.md'], APPS), ALL),
  'a spec change affects every app, since specs are cross-referenced as the single source of truth',
);

ok(
  eq(affectedApps(['scripts/harness-status.mjs'], APPS), ALL),
  'a harness change affects every app',
);

/* ---- aggregation ------------------------------------------------------------ */

ok(
  eq(
    affectedApps(['projects/mood-diner/a.ts', 'projects/portfolio-hub/b.ts'], APPS),
    ['mood-diner', 'portfolio-hub'],
  ),
  'multiple app paths map to each touched app, sorted',
);

ok(
  eq(affectedApps(['projects/mood-diner/a.ts', 'package.json'], APPS), ALL),
  'one repo-wide path among app paths widens the scope to every app',
);

/* ---- path-shape robustness -------------------------------------------------- */

ok(
  eq(affectedApps(['projects\\mood-diner\\src\\a.tsx'], APPS), ['mood-diner']),
  'a backslash-separated path (defensive) still maps to the app',
);

ok(
  eq(affectedApps(['', '  ', 'projects/mood-diner/x.ts'], APPS), ['mood-diner']),
  'blank entries are ignored rather than widening the scope',
);

/* ---- summarizePlaywrightReport: flakes are counted, not hidden by retries ---- */

{
  // Given a real Playwright 1.64 JSON report (trimmed) from a run with one
  // test that failed then passed on retry, one hard failure, one pass and one skip
  const report = JSON.parse(readFileSync(
    new URL('./fixtures/playwright-report/flaky-report.json', import.meta.url), 'utf8'));
  // When it is summarized
  const s = summarizePlaywrightReport(report);
  // Then the retried-then-passed test is counted as flaky and named
  ok(s.flaky === 1, `Given one retried-then-passed test, Then flaky is 1 (got ${s.flaky})`);
  ok(s.flakyTests.length === 1
    && s.flakyTests[0] === '[chromium] e2e/a.spec.js:3 Given a flaky thing › When retried Then it passes',
    `Then the flaky test is named with project, file:line and describe path (got ${JSON.stringify(s.flakyTests)})`);
  ok(s.expected === 1 && s.unexpected === 1 && s.skipped === 1,
    'Then passed / failed / skipped totals come from the report stats');
  ok(s.flaky === report.stats.flaky, "Then the walked count agrees with Playwright's own stats.flaky");
}

{
  // Given an empty or missing report, Then nothing is invented
  const s = summarizePlaywrightReport({});
  ok(s.flaky === 0 && s.expected === 0 && s.flakyTests.length === 0,
    'Given an empty report, Then every count is 0');
}

/* ---- planBrowserSetup: a stalled OS-package install must not hold the suite --- */
// The effects (download, apt, launch probe, system lookup) are injected, so the
// order of decisions is pinned down without spawning anything. Each fake
// records that it ran.
{
  const setup = ({ browser = { ok: true }, deps = { ok: true }, launches = false, system = null }) => {
    const calls = [];
    const logs = [];
    const env = planBrowserSetup({
      installBrowser: () => { calls.push('browser'); return browser; },
      installDeps: () => { calls.push('deps'); return deps; },
      probe: () => { calls.push('probe'); return launches; },
      findSystemChromium: () => { calls.push('system'); return system; },
      log: (line) => logs.push(line),
    });
    return { env, calls, logs: logs.join('\n') };
  };

  const clean = setup({});
  ok(eq(clean.env, {}) && eq(clean.calls, ['browser', 'deps']) && clean.logs === '',
    'Given both installs succeed, When planned, Then the pinned browser is used with no probe and no warning');

  const stalled = setup({ deps: { ok: false, timedOut: true }, launches: true, system: '/usr/bin/google-chrome' });
  ok(eq(stalled.env, {}) && eq(stalled.calls, ['browser', 'deps', 'probe']),
    'Given the OS-package install times out but the pinned browser launches, Then the pinned browser is still used');
  ok(/timed out/.test(stalled.logs) && /without/.test(stalled.logs),
    'Given that timeout, Then the log says it timed out and that the run continues without those packages');

  const failed = setup({ deps: { ok: false, timedOut: false }, launches: true });
  ok(eq(failed.env, {}) && /failed/.test(failed.logs) && !/timed out/.test(failed.logs),
    'Given the OS-package install fails outright, Then the log says failed, not timed out');

  const unusable = setup({ deps: { ok: false, timedOut: true }, launches: false, system: '/usr/bin/google-chrome' });
  ok(eq(unusable.env, { HARNESS_CHROMIUM_PATH: '/usr/bin/google-chrome' }) && eq(unusable.calls, ['browser', 'deps', 'probe', 'system']),
    'Given the packages are missing and the pinned browser cannot launch, Then it falls back to the system Chromium');

  const offline = setup({ browser: { ok: false }, system: '/opt/pw-browsers/chromium' });
  ok(eq(offline.env, { HARNESS_CHROMIUM_PATH: '/opt/pw-browsers/chromium' }) && eq(offline.calls, ['browser', 'system']),
    'Given the browser download fails, Then OS packages are not attempted and the system Chromium is used');

  const nothing = setup({ browser: { ok: false } });
  ok(eq(nothing.env, {}) && /no system Chromium/.test(nothing.logs),
    'Given no download and no system Chromium, Then the env is empty and the log says so');
}

/* ---- summary ---------------------------------------------------------------- */

if (failures > 0) {
  console.error(`\n${failures} test-app self-test(s) FAILED.`);
  process.exit(1);
} else {
  console.log('\nAll test-app self-tests passed.');
}
