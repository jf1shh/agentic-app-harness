#!/usr/bin/env node
// Self-test for the lockfile-pin gate (see check-lockfile-pins.mjs header for
// the incident). The gate blocks merges, so the gate is itself gated:
// known-bad inputs that must fire, known-good inputs that must stay silent,
// and one assertion against the real tree so it cannot drift from reality.
//
// The known-bad case reproduces the incident's shape: an app pinning
// next 16.4.5 while the lockfile's only `next` entry is the hoisted 16.3.8.
//
// Zero dependencies; run with:
//   node scripts/check-lockfile-pins.test.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPinMismatches, loadWorkspaces } from './check-lockfile-pins.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else {
    console.error(`✗ ${label}`);
    failures += 1;
  }
};

const app = (deps) => [{ dir: 'projects/app', deps }];

/* ---- Given a pin the lockfile does not honour, When checked, Then it fires */
{
  const found = findPinMismatches({ 'node_modules/next': { version: '16.3.8' } }, app({ next: '16.4.5' }));
  ok(
    found.length === 1 && found[0].dep === 'next' && found[0].pinned === '16.4.5' && found[0].locked === '16.3.8',
    'stale hoisted version (the next override incident) is reported with both versions',
  );
}

/* ---- Given a pin with no lockfile entry, When checked, Then it fires ----- */
{
  const found = findPinMismatches({}, app({ zod: '4.6.7' }));
  ok(found.length === 1 && found[0].locked === null, 'a pinned dependency missing from the lockfile is reported');
}

/* ---- Given a matching hoisted entry, When checked, Then it stays silent -- */
ok(
  findPinMismatches({ 'node_modules/next': { version: '16.4.5' } }, app({ next: '16.4.5' })).length === 0,
  'matching hoisted version is silent',
);

/* ---- Given a nested entry, When checked, Then it wins over the hoisted one */
{
  const lock = {
    'node_modules/zod': { version: '4.6.7' },
    'projects/app/node_modules/zod': { version: '3.25.76' },
  };
  ok(findPinMismatches(lock, app({ zod: '3.25.76' })).length === 0, "the workspace's own nested copy satisfies its pin");
  ok(
    findPinMismatches(lock, app({ zod: '4.6.7' })).length === 1,
    'a nested copy at the wrong version fires even when the hoisted copy would match',
  );
}

/* ---- Given a range spec, When checked, Then it is out of scope ----------- */
ok(
  findPinMismatches({ 'node_modules/left-pad': { version: '1.3.0' } }, app({ 'left-pad': '^2.0.0' })).length === 0,
  'a range spec is skipped (no semver evaluator here; unpinned-deps owns that rule)',
);

/* ---- The real tree ------------------------------------------------------- */
{
  const lock = JSON.parse(readFileSync(join(REPO_ROOT, 'package-lock.json'), 'utf8'));
  const workspaces = loadWorkspaces(REPO_ROOT);
  const pinned = workspaces.flatMap((w) => Object.values(w.deps)).filter((s) => /^\d/.test(s)).length;
  ok(workspaces.length === 6, `loadWorkspaces finds the six apps (got ${workspaces.length})`);
  ok(pinned > 100, `the real tree gives the gate something to check (${pinned} exact pins)`);
  const found = findPinMismatches(lock.packages, workspaces);
  ok(found.length === 0, `the committed lockfile honours every app pin (${found.length} mismatch(es))`);
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exit(1);
}
console.log('\nAll check-lockfile-pins tests passed.');
