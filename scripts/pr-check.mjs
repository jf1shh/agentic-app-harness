#!/usr/bin/env node
/**
 * Run CI's diff-shaped PR checks locally, before the PR exists.
 *
 * The SDD Sentinel runs eight checks that compare a PR against its base and,
 * for most of them, read the PR body (containment, diff size, blast radius,
 * guardrail integrity). Until now the only way to see them was to push and
 * wait for the Sentinel, then edit the body and wait again. The pre-push hook
 * skips them on purpose (they need a base ref and a body, which a hook does not
 * have). This runs the same scripts with the same arguments, against a draft
 * body file, in a second or two.
 *
 * Usage:
 *   node scripts/pr-check.mjs                          # base origin/master, empty body
 *   node scripts/pr-check.mjs --body-file pr-body.md   # check a draft PR body too
 *   node scripts/pr-check.mjs --fetch                  # git fetch origin master first
 *   node scripts/pr-check.mjs --base origin/main --head HEAD
 *
 * PR_BODY in the environment is used when --body-file is not given.
 * Blocking checks set the exit code; sensors only print, as in CI.
 * Zero dependencies.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', dim: '\x1b[90m', bold: '\x1b[1m', reset: '\x1b[0m' };

/* -------------------------------------------------------------------- */
/* Pure core — exercised by pr-check.test.mjs.                           */
/* -------------------------------------------------------------------- */

/** The diff-shaped checks CI runs on a PR, in the Sentinel's order. */
export const PR_CHECKS = [
  { script: 'check-enum-blast-radius.mjs', blocking: true },
  { script: 'check-guardrail-integrity.mjs', blocking: true },
  { script: 'check-secrets.mjs', blocking: true },
  { script: 'check-containment.mjs', blocking: true },
  { script: 'check-diff-size.mjs', blocking: true },
  { script: 'check-instruction-tamper.mjs', blocking: false },
  { script: 'check-spec-ordering.mjs', blocking: false },
  { script: 'check-readme-freshness.mjs', blocking: false },
];

/** The scripts a workflow file runs with `--base origin/${{ github.base_ref }}`. */
export function diffShapedScriptsIn(workflowText) {
  const re = /scripts\/([\w-]+\.mjs)\s+--base origin\/\$\{\{\s*github\.base_ref\s*\}\}/g;
  return [...workflowText.matchAll(re)].map((m) => m[1]);
}

/** One command per check: `node scripts/<script> --base <base> --head <head>`. */
export function buildPlan({ base, head }) {
  return PR_CHECKS.map((c) => ({ ...c, args: [join('scripts', c.script), '--base', base, '--head', head] }));
}

/** Exit 1 only when a blocking check failed. */
export function exitCodeFor(results) {
  return results.some((r) => r.blocking && r.code !== 0) ? 1 : 0;
}

/* -------------------------------------------------------------------- */
/* Runner                                                                 */
/* -------------------------------------------------------------------- */

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : fallback;
}

function main() {
  const base = arg('base', 'origin/master');
  const head = arg('head', 'HEAD');
  const bodyFile = arg('body-file');
  const body = bodyFile ? readFileSync(bodyFile, 'utf8') : process.env.PR_BODY ?? '';

  if (process.argv.includes('--fetch')) {
    const branch = base.replace(/^origin\//, '');
    console.log(`${C.dim}git fetch origin ${branch}${C.reset}`);
    const f = spawnSync('git', ['fetch', 'origin', branch], { cwd: repoRoot, stdio: 'inherit', timeout: 120_000 });
    if (f.status !== 0) { console.error(`${C.red}git fetch failed; checking against the local ${base}.${C.reset}`); }
  }

  if (spawnSync('git', ['rev-parse', '--verify', '--quiet', base], { cwd: repoRoot }).status !== 0) {
    console.error(`${C.red}Base ref ${base} not found. Run with --fetch, or pass --base <ref>.${C.reset}`);
    process.exit(1);
  }

  console.log(`${C.bold}PR checks: ${base}...${head}, body ${bodyFile ? `from ${bodyFile}` : body ? 'from PR_BODY' : 'empty (pass --body-file to check one)'}${C.reset}`);
  const results = [];
  for (const step of buildPlan({ base, head })) {
    const r = spawnSync(process.execPath, step.args, {
      cwd: repoRoot, encoding: 'utf8', timeout: 120_000, env: { ...process.env, PR_BODY: body },
    });
    const code = r.status ?? 1;
    results.push({ ...step, code });
    const tag = step.blocking ? '' : `${C.dim} (sensor)${C.reset}`;
    const mark = code === 0 ? `${C.green}✓` : step.blocking ? `${C.red}✗` : `${C.yellow}!`;
    console.log(`\n${mark} ${step.script}${C.reset}${tag}`);
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trimEnd();
    if (out) console.log(out.replace(/^/gm, '  '));
    if (r.error) console.log(`  ${C.red}${r.error.message}${C.reset}`);
  }

  const failed = results.filter((r) => r.blocking && r.code !== 0).map((r) => r.script);
  const code = exitCodeFor(results);
  console.log(code === 0
    ? `\n${C.green}${C.bold}All blocking PR checks passed.${C.reset}`
    : `\n${C.red}${C.bold}Blocking PR checks failed: ${failed.join(', ')}${C.reset}`);
  process.exit(code);
}

if (process.argv[1] && process.argv[1].endsWith('pr-check.mjs')) main();
