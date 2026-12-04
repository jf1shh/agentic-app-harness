#!/usr/bin/env node
/**
 * Run every harness self-test (`scripts/*.test.mjs`) in one command.
 *
 * Why this exists: CI listed the self-tests one workflow step at a time, so a
 * new `*.test.mjs` only ran in CI if someone also remembered to add a step for
 * it. Nine of 31 had been forgotten (harness-learn, emit-tasks, token-budget,
 * harness-doctor, run-mutation, harness-status-rdjson, generate-context-digest,
 * emit-github-issues, fix-repowise-mcp-paths): they passed locally and were
 * never run on a PR. Discovering the files by name means a new self-test is
 * picked up the moment it is committed, with nothing else to wire.
 *
 * Runs the files in parallel (each is an independent Node process that writes
 * only to its own temp directory), with a time limit per file so a stall is
 * reported as a stall rather than as silence. Prints one line per file and the
 * full output of any file that failed.
 *
 * Usage:
 *   node scripts/run-self-tests.mjs                 # all self-tests, parallel
 *   node scripts/run-self-tests.mjs --serial        # one at a time
 *   node scripts/run-self-tests.mjs --only history  # files whose name contains "history"
 *   node scripts/run-self-tests.mjs --timeout 60    # seconds per file (default 120)
 *   node scripts/run-self-tests.mjs --dir <path>    # another directory (used by the self-test)
 *
 * Zero dependencies. Exits 0 only when every selected file exits 0.
 */

import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const C = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', dim: '\x1b[90m', bold: '\x1b[1m', reset: '\x1b[0m' };

/* -------------------------------------------------------------------- */
/* Pure core — exercised by run-self-tests.test.mjs.                     */
/* -------------------------------------------------------------------- */

/** The self-test files among `names`, sorted, optionally filtered by substring. */
export function selectSelfTests(names, only = null) {
  return names
    .filter((n) => n.endsWith('.test.mjs'))
    .filter((n) => !only || n.includes(only))
    .sort();
}

/** Totals and the exit code for a list of `{ file, status }` results. */
export function summarize(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  const passed = count('pass');
  const failed = count('fail');
  const timedOut = count('timeout');
  return { total: results.length, passed, failed, timedOut, exitCode: results.length > 0 && passed === results.length ? 0 : 1 };
}

/* -------------------------------------------------------------------- */
/* Runner                                                                 */
/* -------------------------------------------------------------------- */

function runOne(dir, file, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(dir, file)], { cwd: join(dir, '..'), env: { ...process.env, NO_COLOR: '1' } });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      const status = timedOut ? 'timeout' : code === 0 ? 'pass' : 'fail';
      resolve({ file, status, code, ms: Date.now() - started, output });
    });
  });
}

async function runAll(dir, files, { concurrency, timeoutMs }) {
  const results = new Array(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      const r = await runOne(dir, files[i], timeoutMs);
      results[i] = r;
      const mark = r.status === 'pass' ? `${C.green}✓` : r.status === 'timeout' ? `${C.yellow}⏱` : `${C.red}✗`;
      console.log(`${mark} ${r.file}${C.reset} ${C.dim}${(r.ms / 1000).toFixed(1)}s${C.reset}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return results;
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : null;
}

async function main() {
  const dir = arg('dir') ?? dirname(fileURLToPath(import.meta.url));
  const timeoutMs = Number(arg('timeout') ?? 120) * 1000;
  const concurrency = process.argv.includes('--serial') ? 1 : availableParallelism();
  const files = selectSelfTests(readdirSync(dir), arg('only'));

  if (files.length === 0) {
    console.error(`${C.red}No self-tests matched in ${dir}.${C.reset}`);
    process.exit(1);
  }

  console.log(`${C.bold}Running ${files.length} self-test(s), ${concurrency} at a time, ${timeoutMs / 1000}s limit each${C.reset}`);
  const started = Date.now();
  const results = await runAll(dir, files, { concurrency, timeoutMs });

  for (const r of results.filter((x) => x.status !== 'pass')) {
    const why = r.status === 'timeout' ? `stopped after ${timeoutMs / 1000}s with no exit` : `exit code ${r.code}`;
    console.log(`\n${C.red}${C.bold}── ${r.file} (${why}) ──${C.reset}\n${r.output.trimEnd()}`);
  }

  const s = summarize(results);
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const color = s.exitCode === 0 ? C.green : C.red;
  console.log(`\n${color}${s.passed}/${s.total} passed, ${s.failed} failed, ${s.timedOut} timed out (${secs}s)${C.reset}`);
  process.exit(s.exitCode);
}

if (process.argv[1] && process.argv[1].endsWith('run-self-tests.mjs')) main();
