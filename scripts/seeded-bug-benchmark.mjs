#!/usr/bin/env node
/**
 * Seeded-bug benchmark: what do the gates actually catch?
 *
 * The September 6 review (docs/monorepo-hardening.md) found real persistence,
 * audit and release bugs while `harness-status.mjs` printed "0 findings, 0
 * blocking". A green scan says the defined rules found nothing; it does not
 * say how much of the defect space those rules cover. This script measures
 * that directly. It re-introduces each bug in scripts/seeded-bugs.catalog.mjs,
 * one at a time, into a throwaway git worktree of HEAD, runs the gates, and
 * records which gate (if any) went red. The result is a tracked catch rate in
 * docs/seeded-bug-benchmark.json instead of an impression.
 *
 * Gates measured (all blocking in CI or in test-app.mjs):
 *   harness tier  harness-status --gate, harness-learn, check-doc-claims --gate,
 *                 check-loop-stats, check-peer-consistency, check-lockfile-pins, and the diff-shaped
 *                 check-enum-blast-radius, check-guardrail-integrity and
 *                 check-secrets (run against the seed commit, empty PR body),
 *                 plus the self-test of any scripts/*.mjs the seed touches.
 *   app tier      `npx tsc --noEmit` and `npx vitest run` in each app the seed
 *                 touches, exactly as test-app.mjs runs them.
 * Not measured: lint, `next build`/`vite build`, and Playwright + axe. A seed
 * those would stop is reported as missed, so the rate is a floor for the full
 * test-app.mjs gate, not a claim about it.
 *
 * A gate only counts as a catch if it was green on the unmodified tree; a gate
 * that is red at baseline is recorded and ignored. A harness-status run that
 * stays green but reports more informational findings than baseline marks the
 * seed `flagged`, which is not a catch: nothing blocks the merge.
 *
 * Informational, like run-mutation.mjs: it needs installed app dependencies
 * and takes minutes, so it is not part of any gate. Its pure core is
 * self-tested in seeded-bug-benchmark.test.mjs, which CI runs.
 *
 *   node scripts/seeded-bug-benchmark.mjs                 # full run, writes the results file
 *   node scripts/seeded-bug-benchmark.mjs --only id1,id2  # subset, prints only
 *   node scripts/seeded-bug-benchmark.mjs --check         # every seed still applies to HEAD?
 *   node scripts/seeded-bug-benchmark.mjs --rate          # print the committed catch rate
 */

import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEEDS } from './seeded-bugs.catalog.mjs';

export const RESULTS_PATH = 'docs/seeded-bug-benchmark.json';
export const CATEGORIES = ['guardrail', 'pr-41', 'september-review', 'lesson'];
const GATE_TIMEOUT_MS = 10 * 60 * 1000;
const DIFF = ['--base', 'HEAD~1', '--head', 'HEAD'];

/** Every gate the benchmark can run. `scope` decides how often per seed. */
export const GATES = [
  { id: 'harness-status-gate', tier: 'harness', scope: 'repo', args: ['scripts/harness-status.mjs', '--gate'] },
  { id: 'harness-learn', tier: 'harness', scope: 'repo', args: ['scripts/harness-learn.mjs'] },
  { id: 'doc-claims', tier: 'harness', scope: 'repo', args: ['scripts/check-doc-claims.mjs', '--gate'] },
  { id: 'loop-stats', tier: 'harness', scope: 'repo', args: ['scripts/check-loop-stats.mjs'] },
  { id: 'peer-consistency', tier: 'harness', scope: 'repo', args: ['scripts/check-peer-consistency.mjs'] },
  { id: 'lockfile-pins', tier: 'harness', scope: 'repo', args: ['scripts/check-lockfile-pins.mjs'] },
  { id: 'enum-blast-radius', tier: 'harness', scope: 'repo', args: ['scripts/check-enum-blast-radius.mjs', ...DIFF] },
  { id: 'guardrail-integrity', tier: 'harness', scope: 'repo', args: ['scripts/check-guardrail-integrity.mjs', ...DIFF] },
  { id: 'secrets', tier: 'harness', scope: 'repo', args: ['scripts/check-secrets.mjs', ...DIFF] },
  { id: 'script-self-test', tier: 'harness', scope: 'script' },
  { id: 'type-check', tier: 'app', scope: 'app', command: ['npx', ['tsc', '--noEmit']] },
  { id: 'unit-tests', tier: 'app', scope: 'app', command: ['npx', ['vitest', 'run']] },
];

/* -------------------------------------------------------------------- */
/* Pure core — what seeded-bug-benchmark.test.mjs exercises.             */
/* -------------------------------------------------------------------- */

function occurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) count += 1;
  return count;
}

/**
 * Apply one edit to `text`. Throws (with a reason the runner reports as
 * `stale`) unless every anchor occurs exactly once: a seed that silently
 * matches the wrong place, or nothing, measures nothing.
 */
export function applyEdit(text, edit) {
  if ('deleteFrom' in edit) {
    for (const anchor of [edit.deleteFrom, edit.deleteTo]) {
      const n = occurrences(text, anchor);
      if (n !== 1) throw new Error(`anchor found ${n} times in ${edit.file}: ${JSON.stringify(anchor.slice(0, 60))}`);
    }
    const start = text.indexOf(edit.deleteFrom);
    const end = text.indexOf(edit.deleteTo);
    if (end <= start) throw new Error(`deleteTo precedes deleteFrom in ${edit.file}`);
    return text.slice(0, start) + text.slice(end);
  }
  const n = occurrences(text, edit.find);
  if (n !== 1) throw new Error(`find text occurs ${n} times in ${edit.file}: ${JSON.stringify(edit.find.slice(0, 60))}`);
  return text.replace(edit.find, () => edit.replace);
}

/** Structural problems with the catalog itself (not with HEAD). */
export function validateCatalog(seeds) {
  const problems = [];
  const ids = new Set();
  for (const seed of seeds) {
    const where = seed.id ?? '(missing id)';
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(seed.id ?? '')) problems.push(`${where}: id must be kebab-case`);
    if (ids.has(seed.id)) problems.push(`${where}: duplicate id`);
    ids.add(seed.id);
    if (!CATEGORIES.includes(seed.category)) problems.push(`${where}: unknown category ${seed.category}`);
    for (const field of ['source', 'bug']) if (!seed[field]) problems.push(`${where}: missing ${field}`);
    if (!Array.isArray(seed.edits) || seed.edits.length === 0) problems.push(`${where}: no edits`);
    for (const edit of seed.edits ?? []) {
      if (!edit.file) problems.push(`${where}: edit without file`);
      const isDelete = typeof edit.deleteFrom === 'string' && typeof edit.deleteTo === 'string';
      const isReplace = typeof edit.find === 'string' && typeof edit.replace === 'string';
      if (isDelete === isReplace) problems.push(`${where}: edit must be find/replace or deleteFrom/deleteTo`);
      if (isReplace && edit.find === edit.replace) problems.push(`${where}: edit changes nothing`);
    }
  }
  return problems;
}

/** The app directories (`projects/<app>`) a seed edits. */
export function touchedApps(seed) {
  const apps = new Set();
  for (const { file } of seed.edits) {
    const m = file.match(/^projects\/([^/]+)\//);
    if (m) apps.add(m[1]);
  }
  return [...apps].sort();
}

/** The self-tests of the harness scripts a seed edits. */
export function touchedSelfTests(seed, exists = existsSync) {
  const tests = new Set();
  for (const { file } of seed.edits) {
    const m = file.match(/^scripts\/([^/]+)\.mjs$/);
    if (m && !m[1].endsWith('.test') && exists(`scripts/${m[1]}.test.mjs`)) tests.add(`scripts/${m[1]}.test.mjs`);
  }
  return [...tests].sort();
}

/**
 * Concrete invocations of `gate` for `seed`, each with a key used to match it
 * to its baseline run. An app-scoped gate runs once per touched app, a
 * script-scoped one once per touched script's self-test.
 */
export function invocations(gate, seed, exists = existsSync) {
  if (gate.scope === 'repo') return [{ key: gate.id, cmd: 'node', args: gate.args, cwd: '.' }];
  if (gate.scope === 'script') {
    return touchedSelfTests(seed, exists).map((t) => ({ key: `${gate.id}:${t}`, cmd: 'node', args: [t], cwd: '.' }));
  }
  return touchedApps(seed).map((app) => ({
    key: `${gate.id}:${app}`, cmd: gate.command[0], args: gate.command[1], cwd: `projects/${app}`,
  }));
}

/**
 * Classify one seed from its gate runs. `runs` is [{ gate, key, red }];
 * `baselineRed` is the set of invocation keys already red on the clean tree.
 */
export function classifySeed({ runs, baselineRed, flaggedBy = [] }) {
  const counted = runs.filter((r) => !baselineRed.has(r.key));
  const caughtBy = [...new Set(counted.filter((r) => r.red).map((r) => r.gate))].sort();
  const outcome = caughtBy.length ? 'caught' : flaggedBy.length ? 'flagged' : 'missed';
  return { outcome, caughtBy, flaggedBy: caughtBy.length ? [] : flaggedBy };
}

const pct = (n, d) => (d === 0 ? 0 : Math.round((1000 * n) / d) / 10);

/**
 * Headline numbers. `stale` seeds (no longer apply to HEAD) are excluded from
 * the denominator but counted, so a rotting catalog is visible rather than a
 * quietly shrinking one.
 */
export function summarize(rows, gates = GATES) {
  const tierOf = Object.fromEntries(gates.map((g) => [g.id, g.tier]));
  const measured = rows.filter((r) => r.outcome !== 'stale');
  const caught = measured.filter((r) => r.outcome === 'caught');
  const harnessCaught = caught.filter((r) => r.caughtBy.some((g) => tierOf[g] === 'harness'));
  const nonGuardrail = measured.filter((r) => r.category !== 'guardrail');
  const nonGuardrailCaught = nonGuardrail.filter((r) => r.outcome === 'caught');

  const byCategory = {};
  for (const category of CATEGORIES) {
    const inCat = measured.filter((r) => r.category === category);
    const hit = inCat.filter((r) => r.outcome === 'caught').length;
    byCategory[category] = { seeds: inCat.length, caught: hit, rate: pct(hit, inCat.length) };
  }
  const byGate = {};
  for (const gate of gates) byGate[gate.id] = caught.filter((r) => r.caughtBy.includes(gate.id)).length;

  return {
    seeds: rows.length,
    measured: measured.length,
    stale: rows.length - measured.length,
    caught: caught.length,
    flagged: measured.filter((r) => r.outcome === 'flagged').length,
    missed: measured.filter((r) => r.outcome === 'missed').length,
    catchRate: pct(caught.length, measured.length),
    harnessTierCatchRate: pct(harnessCaught.length, measured.length),
    nonGuardrailCatchRate: pct(nonGuardrailCaught.length, nonGuardrail.length),
    byCategory,
    byGate,
  };
}

/** Check a results file is internally consistent with itself and the catalog. */
export function auditResults(results, seeds = SEEDS) {
  const problems = [];
  const catalogIds = seeds.map((s) => s.id).sort();
  const resultIds = results.seeds.map((s) => s.id).sort();
  const missing = catalogIds.filter((id) => !resultIds.includes(id));
  const extra = resultIds.filter((id) => !catalogIds.includes(id));
  if (missing.length) problems.push(`results lack catalog seeds (rerun the benchmark): ${missing.join(', ')}`);
  if (extra.length) problems.push(`results carry seeds no longer in the catalog: ${extra.join(', ')}`);
  const recomputed = summarize(results.seeds);
  if (JSON.stringify(recomputed) !== JSON.stringify(results.summary)) {
    problems.push('summary does not match the seed rows it summarizes (hand-edited, or a stale summarize())');
  }
  return problems;
}

/* -------------------------------------------------------------------- */
/* Runner                                                                */
/* -------------------------------------------------------------------- */

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

function nodeOptions() {
  // Same probe as test-app.mjs: Node 22's built-in webstorage shadows jsdom's.
  const ok = spawnSync(process.execPath, ['--no-experimental-webstorage', '-e', '']).status === 0;
  return ok ? `${process.env.NODE_OPTIONS ?? ''} --no-experimental-webstorage`.trim() : process.env.NODE_OPTIONS ?? '';
}

function makeWorktree(repo) {
  const dir = mkdtempSync(join(tmpdir(), 'seeded-bugs-'));
  execFileSync('git', ['worktree', 'add', '--detach', '-q', dir, 'HEAD'], { cwd: repo, stdio: 'pipe' });
  // Share the installed dependencies rather than reinstalling per run.
  const nm = [['node_modules', 'node_modules'], ...readdirSync(join(repo, 'projects'))
    .map((app) => [`projects/${app}/node_modules`, `projects/${app}/node_modules`])];
  for (const [from, to] of nm) if (existsSync(join(repo, from))) symlinkSync(join(repo, from), join(dir, to), 'dir');
  return dir;
}

function run(inv, root, env) {
  const t0 = Date.now();
  const r = spawnSync(inv.cmd, inv.args, {
    cwd: join(root, inv.cwd), env, encoding: 'utf8', timeout: GATE_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024,
  });
  const output = strip(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).split(root).join('.');
  const timedOut = r.error?.code === 'ETIMEDOUT';
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  const evidence = lines.find((l) => /\bFAIL(ED)?\b|error TS|✗|×|AssertionError|^not ok|Error:/.test(l)) ?? lines.at(-1) ?? '';
  return { red: r.status !== 0 || timedOut, timedOut, seconds: Math.round((Date.now() - t0) / 100) / 10, evidence: evidence.slice(0, 240) };
}

function informationalFindings(root) {
  try { return JSON.parse(readFileSync(join(root, 'harness-status.json'), 'utf8')).summary.total; }
  catch { return null; }
}

function resetTo(root, base) {
  execFileSync('git', ['reset', '-q', '--hard', base], { cwd: root });
  // -e keeps the node_modules symlinks: git does not treat a symlink as the
  // ignored node_modules/ directory, so a bare clean would delete them.
  execFileSync('git', ['clean', '-fdq', '-e', 'node_modules'], { cwd: root });
}

function applySeed(root, seed) {
  const files = new Map();
  for (const edit of seed.edits) {
    const path = join(root, edit.file);
    if (!files.has(edit.file)) {
      if (!existsSync(path)) throw new Error(`file not found: ${edit.file}`);
      files.set(edit.file, readFileSync(path, 'utf8'));
    }
    files.set(edit.file, applyEdit(files.get(edit.file), edit));
  }
  for (const [file, text] of files) writeFileSync(join(root, file), text);
}

function checkOnly(repo) {
  let stale = 0;
  for (const seed of SEEDS) {
    try {
      for (const edit of seed.edits) applyEdit(readFileSync(join(repo, edit.file), 'utf8'), edit);
      console.log(`  ok     ${seed.id}`);
    } catch (e) { stale += 1; console.log(`  STALE  ${seed.id}: ${e.message}`); }
  }
  console.log(`\n${SEEDS.length - stale}/${SEEDS.length} seeds apply to the working tree.`);
  return stale === 0;
}

function main() {
  const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const problems = validateCatalog(SEEDS);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

  if (process.argv.includes('--rate')) {
    const results = JSON.parse(readFileSync(join(repo, RESULTS_PATH), 'utf8'));
    console.log(`${results.summary.catchRate}%`);
    return;
  }
  if (process.argv.includes('--check')) process.exit(checkOnly(repo) ? 0 : 1);

  const only = arg('--only')?.split(',');
  const seeds = only ? SEEDS.filter((s) => only.includes(s.id)) : SEEDS;
  const root = makeWorktree(repo);
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const env = { ...process.env, PR_BODY: '', CI: '1', FORCE_COLOR: '0', NODE_OPTIONS: nodeOptions() };
  const commit = ['-c', 'user.name=seeded-bug-benchmark', '-c', 'user.email=benchmark@localhost', '-c', 'commit.gpgsign=false'];
  console.log(`Seeded-bug benchmark at ${base.slice(0, 7)}: ${seeds.length} seed(s), worktree ${root}`);

  const rows = [];
  try {
    // Baseline: every invocation any seed will need, on the clean tree. Diff-shaped
    // gates need a commit to diff against, so baseline runs on an empty one.
    execFileSync('git', [...commit, 'commit', '-q', '--allow-empty', '-m', 'baseline'], { cwd: root });
    const needed = new Map();
    for (const seed of seeds) for (const gate of GATES) {
      for (const inv of invocations(gate, seed, (p) => existsSync(join(root, p)))) needed.set(inv.key, inv);
    }
    const baselineRed = new Set();
    let baselineFindings = null;
    for (const inv of needed.values()) {
      const r = run(inv, root, env);
      if (inv.key === 'harness-status-gate') baselineFindings = informationalFindings(root);
      if (r.red) baselineRed.add(inv.key);
      console.log(`  baseline ${r.red ? 'RED  ' : 'green'} ${inv.key} (${r.seconds}s)${r.red ? ` — ${r.evidence}` : ''}`);
    }

    for (const seed of seeds) {
      resetTo(root, base);
      const row = { id: seed.id, category: seed.category, source: seed.source, bug: seed.bug };
      try { applySeed(root, seed); } catch (e) {
        rows.push({ ...row, outcome: 'stale', caughtBy: [], flaggedBy: [], reason: e.message });
        console.log(`\n${seed.id}: STALE — ${e.message}`);
        continue;
      }
      execFileSync('git', [...commit, 'commit', '-q', '-am', `seed: ${seed.id}`], { cwd: root });
      const runs = [];
      const evidence = {};
      const flaggedBy = [];
      for (const gate of GATES) {
        for (const inv of invocations(gate, seed, (p) => existsSync(join(root, p)))) {
          const r = run(inv, root, env);
          runs.push({ gate: gate.id, key: inv.key, red: r.red });
          if (r.red && !baselineRed.has(inv.key)) evidence[inv.key] = r.evidence;
          if (gate.id === 'harness-status-gate' && !r.red) {
            const n = informationalFindings(root);
            if (baselineFindings !== null && n !== null && n > baselineFindings) flaggedBy.push('harness-status (informational)');
          }
        }
      }
      const verdict = classifySeed({ runs, baselineRed, flaggedBy });
      rows.push({ ...row, ...verdict, evidence });
      console.log(`\n${seed.id}: ${verdict.outcome.toUpperCase()}${verdict.caughtBy.length ? ` by ${verdict.caughtBy.join(', ')}` : ''}`);
      for (const [k, v] of Object.entries(evidence)) console.log(`    ${k}: ${v}`);
    }

    const summary = summarize(rows);
    console.log(`\nCaught ${summary.caught}/${summary.measured} (${summary.catchRate}%); ` +
      `harness tier alone ${summary.harnessTierCatchRate}%; excluding guardrail seeds ${summary.nonGuardrailCatchRate}%. ` +
      `${summary.flagged} flagged only, ${summary.missed} missed, ${summary.stale} stale.`);
    for (const r of rows.filter((x) => x.outcome !== 'caught')) console.log(`  ${r.outcome.padEnd(7)} ${r.id}`);

    if (!only) {
      const results = {
        commit: base,
        node: process.version,
        measuredGates: GATES.map(({ id, tier }) => ({ id, tier })),
        notMeasured: ['lint', 'production build', 'Playwright E2E + axe'],
        baselineRed: [...baselineRed].sort(),
        summary,
        seeds: rows,
      };
      writeFileSync(join(repo, RESULTS_PATH), `${JSON.stringify(results, null, 2)}\n`);
      console.log(`\nWrote ${RESULTS_PATH}`);
    }
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', root], { cwd: repo });
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
