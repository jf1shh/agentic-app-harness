#!/usr/bin/env node
// Self-test for the seeded-bug benchmark (see seeded-bug-benchmark.mjs).
// The benchmark itself needs installed app dependencies and minutes of wall
// clock, so CI does not run it. What CI can run, and does, is this: the pure
// core that decides "caught", the catalog's structure, and the committed
// results file's consistency with both. A hand-edited catch rate, or a seed
// added to the catalog without rerunning the benchmark, fails here.
//
// Zero dependencies; run with:
//   node scripts/seeded-bug-benchmark.test.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEEDS } from './seeded-bugs.catalog.mjs';
import {
  applyEdit, auditResults, classifySeed, invocations, GATES, RESULTS_PATH,
  summarize, touchedApps, touchedSelfTests, validateCatalog,
} from './seeded-bug-benchmark.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else { console.error(`✗ ${label}`); failures += 1; }
};
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

/* ---- applyEdit ---------------------------------------------------------- */

ok(applyEdit('a b c', { file: 'f', find: 'b', replace: 'B' }) === 'a B c',
  'Given a unique anchor, When applied, Then it is replaced');
ok(throws(() => applyEdit('a b b', { file: 'f', find: 'b', replace: 'B' })),
  'Given an anchor that occurs twice, When applied, Then the seed is refused as stale');
ok(throws(() => applyEdit('a c', { file: 'f', find: 'b', replace: 'B' })),
  'Given an anchor that no longer exists, When applied, Then the seed is refused as stale');
ok(applyEdit('x $1 y', { file: 'f', find: 'x', replace: '$&$&' }) === '$&$& $1 y',
  'Given a replacement with $ patterns, When applied, Then it is inserted literally');
ok(applyEdit('keep\nA\nB\nC\nend', { file: 'f', deleteFrom: 'A\n', deleteTo: 'C\n' }) === 'keep\nC\nend',
  'Given deleteFrom/deleteTo anchors, When applied, Then the span between them is removed');
ok(throws(() => applyEdit('C\nA\n', { file: 'f', deleteFrom: 'A\n', deleteTo: 'C\n' })),
  'Given deleteTo before deleteFrom, When applied, Then the seed is refused');

/* ---- validateCatalog ---------------------------------------------------- */

const good = { id: 'a-b', category: 'lesson', source: 's', bug: 'b', edits: [{ file: 'f', find: 'x', replace: 'y' }] };
ok(validateCatalog([good]).length === 0, 'Given a well-formed seed, When validated, Then no problems');
ok(validateCatalog([good, good]).some((p) => p.includes('duplicate')),
  'Given two seeds with one id, When validated, Then the duplicate is reported');
ok(validateCatalog([{ ...good, category: 'misc' }]).some((p) => p.includes('category')),
  'Given an unknown category, When validated, Then it is reported');
ok(validateCatalog([{ ...good, edits: [{ file: 'f', find: 'x', replace: 'x' }] }]).some((p) => p.includes('changes nothing')),
  'Given an edit whose replacement equals its anchor, When validated, Then it is reported');
ok(validateCatalog(SEEDS).length === 0, 'Given the real catalog, When validated, Then it is well-formed');

/* ---- scoping ------------------------------------------------------------ */

const multi = { ...good, edits: [
  { file: 'projects/mood-diner/src/lib/storage.ts', find: 'a', replace: 'b' },
  { file: 'scripts/serve-dist.mjs', find: 'a', replace: 'b' },
  { file: 'scripts/no-test-here.mjs', find: 'a', replace: 'b' },
] };
ok(JSON.stringify(touchedApps(multi)) === '["mood-diner"]', 'Given an app edit, When scoped, Then only that app is named');
ok(JSON.stringify(touchedSelfTests(multi, (p) => p === 'scripts/serve-dist.test.mjs')) === '["scripts/serve-dist.test.mjs"]',
  'Given script edits, When scoped, Then only scripts with a self-test map to one');
const unit = GATES.find((g) => g.id === 'unit-tests');
const [inv] = invocations(unit, multi);
ok(inv.cwd === 'projects/mood-diner' && inv.key === 'unit-tests:mood-diner',
  'Given an app-scoped gate, When expanded, Then it runs in the touched app with a per-app baseline key');
ok(invocations(unit, good).length === 0, 'Given a seed touching no app, When expanded, Then app gates do not run');

/* ---- classifySeed ------------------------------------------------------- */

const red = (gate, key = gate) => ({ gate, key, red: true });
const green = (gate, key = gate) => ({ gate, key, red: false });
ok(classifySeed({ runs: [green('a'), red('b')], baselineRed: new Set() }).outcome === 'caught',
  'Given one gate red after seeding, When classified, Then the seed is caught');
ok(classifySeed({ runs: [red('b')], baselineRed: new Set(['b']) }).outcome === 'missed',
  'Given the only red gate was already red at baseline, When classified, Then it is not a catch');
const flagged = classifySeed({ runs: [green('a')], baselineRed: new Set(), flaggedBy: ['scan'] });
ok(flagged.outcome === 'flagged' && flagged.caughtBy.length === 0,
  'Given only an informational finding, When classified, Then it is flagged, not caught');
ok(classifySeed({ runs: [red('u', 'u:x'), red('u', 'u:y')], baselineRed: new Set(['u:x']) }).caughtBy.join() === 'u',
  'Given a gate red in two apps with one red at baseline, When classified, Then it counts once');

/* ---- summarize ---------------------------------------------------------- */

const rows = [
  { id: '1', category: 'guardrail', outcome: 'caught', caughtBy: ['harness-status-gate'] },
  { id: '2', category: 'lesson', outcome: 'caught', caughtBy: ['unit-tests'] },
  { id: '3', category: 'lesson', outcome: 'missed', caughtBy: [] },
  { id: '4', category: 'september-review', outcome: 'flagged', caughtBy: [] },
  { id: '5', category: 'lesson', outcome: 'stale', caughtBy: [] },
];
const s = summarize(rows);
ok(s.measured === 4 && s.stale === 1, 'Given a stale seed, When summarized, Then it leaves the denominator but is counted');
ok(s.catchRate === 50, 'Given 2 of 4 measured seeds caught, When summarized, Then the catch rate is 50');
ok(s.harnessTierCatchRate === 25, 'Given one catch only by an app gate, When summarized, Then the harness-tier rate excludes it');
ok(Math.abs(s.nonGuardrailCatchRate - 33.3) < 1e-9, 'Given the guardrail seed excluded, When summarized, Then 1 of 3 is 33.3');
ok(s.byGate['unit-tests'] === 1 && s.byCategory.lesson.seeds === 2, 'Given rows, When summarized, Then per-gate and per-category counts add up');

/* ---- the committed results --------------------------------------------- */

const results = JSON.parse(readFileSync(join(REPO_ROOT, RESULTS_PATH), 'utf8'));
const problems = auditResults(results);
for (const p of problems) console.error(`  ${p}`);
ok(problems.length === 0, `Given ${RESULTS_PATH}, When audited, Then it covers the catalog and its summary recomputes`);
const tampered = structuredClone(results);
tampered.summary.catchRate += 1;
ok(auditResults(tampered).length > 0, 'Given a hand-edited catch rate, When audited, Then it is rejected');

if (failures) {
  console.error(`\n${failures} seeded-bug-benchmark self-test(s) failed.`);
  process.exit(1);
}
console.log('\nAll seeded-bug-benchmark self-tests passed.');
