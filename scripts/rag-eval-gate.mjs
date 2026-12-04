#!/usr/bin/env node
// Harness gate: LexiVault retrieval-hit-rate (RAG).
//
// Runs projects/legal-financial-rag/eval/retrieval.eval.ts under Vitest (a
// deterministic, LLM-free run of the app's real hybrid search engine over a
// golden query set), then scores the ranked hits and enforces two floors:
//   - hit-rate@K : share of golden queries whose expected document is in the topK
//   - MRR         : mean reciprocal rank of the expected document
//
// Exits non-zero (blocking) if either metric falls below its floor, so a change
// that quietly degrades retrieval ranking fails CI the same way a guardrail
// regression does. Zero-dependency Node ESM — no PowerShell required.
//
// Vitest is used only as the TypeScript runner the app already has. This gate
// ran on promptfoo until 2026-12: one deterministic 20-query check was holding
// 629 of the lockfile's 1,727 packages and every critical advisory in the repo.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_DIR = join(__dirname, '..', 'projects', 'legal-financial-rag');

const EVAL_CONFIG = 'eval/vitest.config.ts'; // relative to APP_DIR

// Quality floors. Set just below the current deterministic baseline so the gate
// catches a real ranking regression without flaking. Raise as the engine improves.
export const MIN_HIT_RATE_AT_K = 0.9; // ≥ 90% of golden queries retrieve the right doc in topK
export const MIN_MRR = 0.75; // mean reciprocal rank of the expected document

const C = {
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  gray: '\x1b[90m',
  reset: '\x1b[0m',
};

function header(title) {
  console.log(`${C.cyan}=========================================${C.reset}`);
  console.log(`${C.cyan} ${title}${C.reset}`);
  console.log(`${C.cyan}=========================================${C.reset}`);
}

// Resolve Vitest's JS entrypoint and run it with `node` directly, rather than
// the platform `.bin` shim: since Node's CVE-2024-27980 fix, spawnSync cannot
// launch a Windows `.cmd`/`.bat` without shell:true (it errors EINVAL), which
// once silently broke this gate on a windows-latest CI runner. Invoking the JS
// with process.execPath is uniform across Windows/macOS/Linux.
function resolveVitestEntry() {
  // Resolve the way Node actually would from APP_DIR, not a hardcoded nested
  // path: the repo root is an npm workspace, so the app's vitest commonly
  // hoists to the root node_modules rather than nesting under APP_DIR. Walk the
  // resolver's own lookup path instead of `require.resolve('<pkg>/package.json')`,
  // which fails for any package whose `exports` map omits `./package.json`.
  const req = createRequire(join(APP_DIR, 'package.json'));
  const searchPaths = req.resolve.paths('vitest') || [];
  const pkgPath = searchPaths.map((p) => join(p, 'vitest', 'package.json')).find((p) => existsSync(p));
  if (!pkgPath) throw new Error('vitest is not resolvable from ' + APP_DIR);
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.vitest;
  if (!rel) throw new Error('vitest package.json has no bin entry');
  return join(dirname(pkgPath), rel);
}

/* -------------------------------------------------------------------- */
/* Pure scoring — what rag-eval-gate.test.mjs exercises.                  */
/* -------------------------------------------------------------------- */

/**
 * Score one golden case by the reciprocal rank of its expected document.
 * `inTopK` decides the hit rate; `reciprocalRank` (1/rank, 0 if never
 * retrieved) feeds MRR, and is kept even when the rank is outside topK.
 *
 * @param {{ query: string, expectedDocId: string, ranked: { documentId: string, score?: number }[] }} c
 * @param {number} topK
 */
export function scoreCase(c, topK) {
  const ranked = Array.isArray(c.ranked) ? c.ranked : [];
  const rankIdx = ranked.findIndex((r) => r && r.documentId === c.expectedDocId);
  const rank = rankIdx === -1 ? 0 : rankIdx + 1;
  const inTopK = rank > 0 && rank <= topK;
  const reciprocalRank = rank > 0 ? 1 / rank : 0;

  const topHit = ranked[0]
    ? `${ranked[0].documentId} @ ${Math.round((ranked[0].score || 0) * 100)}%`
    : '<no hits>';

  let reason;
  if (inTopK) reason = `${c.expectedDocId} at rank ${rank} (RR=${reciprocalRank.toFixed(2)}); top hit ${topHit}`;
  else if (rank > 0) reason = `${c.expectedDocId} ranked ${rank}, outside topK=${topK}; top hit ${topHit}`;
  else reason = `${c.expectedDocId} not retrieved at all; top hit ${topHit}`;

  return { query: c.query, rank, inTopK, reciprocalRank, reason };
}

/** hit-rate@K and MRR across every case the eval produced. */
export function summarize({ topK, results }) {
  const scored = results.map((c) => scoreCase(c, topK));
  const total = scored.length;
  const hits = scored.filter((s) => s.inTopK).length;
  const rrSum = scored.reduce((sum, s) => sum + s.reciprocalRank, 0);
  return {
    total,
    hits,
    hitRateAtK: total ? hits / total : 0,
    mrr: total ? rrSum / total : 0,
    failures: scored.filter((s) => !s.inTopK),
  };
}

/** The gate decision. An eval that scored no cases proved nothing, so it fails. */
export function verdict({ total, hitRateAtK, mrr }) {
  const hitRateOk = hitRateAtK >= MIN_HIT_RATE_AT_K;
  const mrrOk = mrr >= MIN_MRR;
  return { hitRateOk, mrrOk, pass: total > 0 && hitRateOk && mrrOk };
}

/* -------------------------------------------------------------------- */
/* CLI                                                                    */
/* -------------------------------------------------------------------- */

function main() {
  header('Harness Gate — RAG Retrieval Hit Rate');

  let entry;
  try {
    entry = resolveVitestEntry();
  } catch {
    console.error(`${C.red}vitest is not installed in ${APP_DIR}.${C.reset}`);
    console.error(`${C.gray}Run 'npm install' in projects/legal-financial-rag first.${C.reset}`);
    process.exit(2);
  }

  const outDir = mkdtempSync(join(tmpdir(), 'rag-eval-'));
  const outFile = join(outDir, 'results.json');

  const run = spawnSync(process.execPath, [entry, 'run', '--config', EVAL_CONFIG], {
    cwd: APP_DIR,
    encoding: 'utf8',
    env: { ...process.env, RAG_EVAL_OUT: outFile },
  });

  let data;
  try {
    data = JSON.parse(readFileSync(outFile, 'utf8'));
  } catch (e) {
    console.error(`${C.red}Could not read the eval output (${e.message}).${C.reset}`);
    if (run.error) console.error(`${C.gray}spawn error: ${run.error.message}${C.reset}`);
    console.error(`${C.gray}vitest exit code: ${run.status}${C.reset}`);
    if (run.stdout) console.error(run.stdout.slice(-2000));
    if (run.stderr) console.error(run.stderr.slice(-2000));
    process.exit(2);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }

  if (run.status !== 0 || !Array.isArray(data?.results) || typeof data.topK !== 'number') {
    console.error(`${C.red}The eval did not complete cleanly (vitest exit code ${run.status}).${C.reset}`);
    if (run.stdout) console.error(run.stdout.slice(-2000));
    if (run.stderr) console.error(run.stderr.slice(-2000));
    process.exit(2);
  }

  const { total, hits, hitRateAtK, mrr, failures } = summarize(data);

  console.log(
    `Golden queries: ${total} | In-topK: ${hits}/${total} | ` +
      `hit-rate@K: ${(hitRateAtK * 100).toFixed(1)}% | MRR: ${mrr.toFixed(3)}`,
  );

  if (failures.length) {
    console.log(`\n${C.yellow}Cases outside topK:${C.reset}`);
    for (const f of failures) console.log(`${C.gray}  • ${f.query}\n      ${f.reason}${C.reset}`);
  }

  const { hitRateOk, mrrOk, pass } = verdict({ total, hitRateAtK, mrr });

  console.log('');
  console.log(
    `hit-rate@K ${hitRateOk ? C.green + 'PASS' : C.red + 'FAIL'}${C.reset} ` +
      `(${(hitRateAtK * 100).toFixed(1)}% ≥ ${(MIN_HIT_RATE_AT_K * 100).toFixed(0)}%)`,
  );
  console.log(
    `MRR         ${mrrOk ? C.green + 'PASS' : C.red + 'FAIL'}${C.reset} ` +
      `(${mrr.toFixed(3)} ≥ ${MIN_MRR.toFixed(2)})`,
  );

  if (pass) {
    console.log(`\n${C.green}RAG retrieval-hit-rate gate PASSED.${C.reset}`);
    process.exit(0);
  }
  console.error(`\n${C.red}RAG retrieval-hit-rate gate FAILED: retrieval quality below floor.${C.reset}`);
  process.exit(1);
}

if (process.argv[1] && process.argv[1].endsWith('rag-eval-gate.mjs')) main();
