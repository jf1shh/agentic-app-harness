#!/usr/bin/env node
/**
 * Lockfile-pin gate — the version an app pins in its own package.json must be
 * the version the shared root lockfile resolves for it.
 *
 * The incident: the root package.json carried `overrides.next: "16.3.8"`
 * (added to force a security bump), and later Dependabot PRs moved the three
 * Next.js apps to an exact `"next": "16.4.5"`. An override beats a workspace's
 * own pin, so the lockfile kept resolving 16.3.8. Every check stayed green —
 * the bump merged, CI passed, Pages deployed — and the build that shipped was
 * still the version the bump existed to leave. The same override silently held
 * vitest at 4.1.11 against six apps pinning 4.1.12. `npm ls` called both
 * "invalid"; nothing ran `npm ls`.
 *
 * Scope is deliberately narrow: only a workspace's *direct* dependencies, and
 * only exact-version specs (which is every app dependency here — the
 * `unpinned-deps` guardrail enforces it). Transitive "invalid" entries that
 * come from a third-party package's own range are not this repo's claim to
 * break, and judging them would need a semver-range evaluator this
 * zero-dependency script does not carry.
 *
 * Not diff-shaped: like check-peer-consistency.mjs, it reads the tree as it
 * stands. Zero dependencies, no network. Run with:
 *   node scripts/check-lockfile-pins.mjs
 */

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };

const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/**
 * @param {Record<string, {version?: string}>} lockPackages  `packages` from package-lock.json
 * @param {{ dir: string, deps: Record<string, string> }[]} workspaces
 *   `dir` is the workspace's repo-relative path, e.g. `projects/mood-diner`.
 * @returns {{ workspace: string, dep: string, pinned: string, locked: string|null }[]}
 *   `locked: null` means the lockfile has no entry for the dependency at all.
 */
export function findPinMismatches(lockPackages, workspaces) {
  const out = [];
  for (const { dir, deps } of workspaces) {
    for (const [dep, spec] of Object.entries(deps)) {
      if (!EXACT.test(spec)) continue;
      // Node resolution order: the workspace's own node_modules, then the hoisted root.
      const entry = lockPackages[`${dir}/node_modules/${dep}`] ?? lockPackages[`node_modules/${dep}`];
      const locked = entry?.version ?? null;
      if (locked !== spec) out.push({ workspace: dir, dep, pinned: spec, locked });
    }
  }
  return out;
}

/** Every `projects/<name>/package.json` on disk, as `{ dir, deps }[]`. */
export function loadWorkspaces(repoRoot) {
  const out = [];
  for (const entry of readdirSync(join(repoRoot, 'projects'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(join(repoRoot, 'projects', entry.name, 'package.json'), 'utf8'));
    } catch {
      continue; // not an app
    }
    out.push({ dir: `projects/${entry.name}`, deps: { ...pkg.dependencies, ...pkg.devDependencies } });
  }
  return out;
}

function main() {
  const repoRoot = join(__dirname, '..');
  const lock = JSON.parse(readFileSync(join(repoRoot, 'package-lock.json'), 'utf8'));
  const workspaces = loadWorkspaces(repoRoot);
  const mismatches = findPinMismatches(lock.packages ?? {}, workspaces);

  if (mismatches.length === 0) {
    console.log(
      `${C.green}LOCKFILE-PINS gate PASSED.${C.reset} ${workspaces.length} app(s) checked — ` +
        'every pinned dependency resolves to its pinned version.',
    );
    return;
  }

  console.error(`${C.red}LOCKFILE-PINS gate FAILED.${C.reset}`);
  for (const m of mismatches) {
    console.error(
      `  ${C.cyan}${m.workspace}${C.reset}: ${C.yellow}${m.dep}${C.reset} is pinned to ${m.pinned} ` +
        `but package-lock.json resolves ${m.locked ?? 'nothing'}.`,
    );
  }
  console.error(
    '\nThe app would build against a version its package.json does not name. Usual causes: a root\n' +
      '`overrides` entry that outlived the bump it was added for, or a package.json edited without\n' +
      'refreshing the lockfile. Fix the override or run `npm install`, then commit package-lock.json.',
  );
  process.exit(1);
}

if (process.argv[1] && process.argv[1].endsWith('check-lockfile-pins.mjs')) main();
