#!/usr/bin/env node
// Token Budget — a non-blocking sensor that flags when the always-loaded
// context grows past a threshold.
//
// The threshold check MEASURES the always-loaded files directly: it starts at
// CLAUDE.md, follows its `@path` import lines (CLAUDE.md -> AGENTS.md ->
// .agents/AGENTS.md), and estimates tokens at ~4 characters per token. It used
// to rely only on sessions an agent self-reported via `--record`; none were
// ever recorded, so the check never fired while the context sat well past the
// warning threshold. Self-reported sessions are still accepted and still drive
// the trend finding, but the threshold no longer depends on anyone remembering
// to report. Sensor only — never gates a merge. Observability, not enforcement.
//
// Usage:
//   node scripts/token-budget.mjs                     # report
//   node scripts/token-budget.mjs --record            # read JSON from stdin + record
//   node scripts/token-budget.mjs --json              # machine-readable report
//   node scripts/token-budget.mjs --quiet             # exit code only
//
// Self-report examples (agent pipes this to --record):
//   echo '{"totalTokens":45000,"contextTokens":12000,"completionTokens":8000}' \
//     | node scripts/token-budget.mjs --record
//
// Data file: token-budget.json (committed to the repo, like harness-history.json).
//
// Zero dependencies. Exits 0 when no threshold is crossed, 1 otherwise.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..');
const budgetPath = join(repoRoot, 'token-budget.json');

// Thresholds for always-loaded context tokens. These are per-session costs
// paid before any task-specific work begins — the rulebook, skills, workspace
// map, and other files every agent loads.
const WARN_THRESHOLD = 15_000;  // medium severity
const CRIT_THRESHOLD = 25_000;  // high severity
// How many consecutive sessions with contextTokens above the warn threshold
// before it's considered a systemic trend worth flagging.
const TREND_WINDOW = 5;

const MAX_SESSIONS = 200; // bounded growth, same discipline as harness-history.mjs

// A rough, tokenizer-free estimate. English prose and Markdown average about
// four characters per token; the point is a stable, dependency-free number
// that moves when the files move, not an exact count.
const CHARS_PER_TOKEN = 4;
// Claude Code loads CLAUDE.md at the repo root and inlines any line that is
// exactly `@<path>`, resolved relative to the importing file.
const ALWAYS_LOADED_ENTRY = 'CLAUDE.md';
const IMPORT_RE = /^@(\S+)\s*$/;

const C = {
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m',
  dim: '\x1b[90m', bold: '\x1b[1m', reset: '\x1b[0m',
};

// ---------------------------------------------------------------------------
// Data model
// ---------------------------------------------------------------------------

/**
 * @typedef {{
 *   at: string,
 *   commit: string,
 *   totalTokens: number,
 *   contextTokens: number,
 *   completionTokens: number,
 *   agent?: string,
 *   note?: string
 * }} TokenSession
 */

/** @returns {TokenSession[]} */
export function loadBudget(readFile = readFileSync) {
  if (!existsSync(budgetPath)) return [];
  try {
    const parsed = JSON.parse(readFile(budgetPath, 'utf8'));
    if (!Array.isArray(parsed.sessions)) throw new Error('malformed');
    return parsed.sessions;
  } catch {
    return [];
  }
}

/** @param {TokenSession[]} sessions */
export function saveBudget(sessions, writeFile = writeFileSync) {
  const trimmed = sessions.slice(-MAX_SESSIONS);
  writeFile(budgetPath, JSON.stringify({ schemaVersion: 1, sessions: trimmed }, null, 2) + '\n');
}

/** @returns {{ sha: string|null, dirty: boolean }} */
function currentGitState() {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot }).toString().trim();
    const porcelain = execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot }).toString();
    return { sha, dirty: porcelain.trim().length > 0 };
  } catch {
    return { sha: null, dirty: true };
  }
}

// ---------------------------------------------------------------------------
// Measurement — the always-loaded context, read from disk
// ---------------------------------------------------------------------------

/**
 * Measure the always-loaded instruction files: the entry file plus every file
 * it pulls in through `@path` import lines, recursively, each counted once.
 * `readFile` is injectable so the self-test can measure an in-memory tree.
 *
 * @returns {{ files: {path: string, chars: number, estTokens: number}[], chars: number, estTokens: number }}
 */
export function measureAlwaysLoaded({ root = repoRoot, entry = ALWAYS_LOADED_ENTRY, readFile = readFileSync } = {}) {
  const files = [];
  const seen = new Set();
  const visit = (relPath) => {
    const normalized = relative(root, join(root, relPath));
    if (seen.has(normalized)) return;
    seen.add(normalized);
    let text;
    try {
      text = readFile(join(root, normalized), 'utf8');
    } catch {
      return; // a dangling import loads nothing, so it costs nothing
    }
    files.push({ path: normalized, chars: text.length, estTokens: Math.ceil(text.length / CHARS_PER_TOKEN) });
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(IMPORT_RE);
      if (m) visit(join(dirname(normalized), m[1]));
    }
  };
  visit(entry);
  const chars = files.reduce((sum, f) => sum + f.chars, 0);
  return { files, chars, estTokens: Math.ceil(chars / CHARS_PER_TOKEN) };
}

/**
 * Threshold findings for a measurement. Same ruleIds the session-based check
 * used, so harness-history.json keeps one continuous series per rule.
 */
export function analyzeMeasurement(measurement) {
  const { estTokens, files } = measurement;
  const evidence = files.map((f) => ({
    file: f.path,
    line: 0,
    snippet: `${f.chars.toLocaleString()} chars ≈ ${f.estTokens.toLocaleString()} tokens`,
  }));
  if (estTokens >= CRIT_THRESHOLD) {
    return [{
      ruleId: 'token-budget:context-critical',
      severity: 'high',
      title: `Always-loaded context is critically large (≈${estTokens.toLocaleString()} tokens, measured)`,
      detail: `${files.map((f) => f.path).join(' + ')} load into every agent session and together exceed the ${CRIT_THRESHOLD.toLocaleString()}-token critical threshold. Move reference material behind links (see docs/SLIM_RULEBOOK_PROPOSAL.md).`,
      evidence,
    }];
  }
  if (estTokens >= WARN_THRESHOLD) {
    return [{
      ruleId: 'token-budget:context-warning',
      severity: 'medium',
      title: `Always-loaded context is large (≈${estTokens.toLocaleString()} tokens, measured)`,
      detail: `${files.map((f) => f.path).join(' + ')} load into every agent session and together exceed the ${WARN_THRESHOLD.toLocaleString()}-token warning threshold. Move reference material behind links (see docs/SLIM_RULEBOOK_PROPOSAL.md).`,
      evidence,
    }];
  }
  return [];
}

/**
 * Measured threshold findings, plus the session trend finding when
 * self-reported sessions exist. Session-based threshold findings are dropped:
 * the measurement answers the same question without depending on a report.
 */
export function combinedFindings(measurement, sessions) {
  const measured = analyzeMeasurement(measurement);
  const trend = analyzeSessions(sessions).findings
    .filter((f) => f.ruleId === 'token-budget:context-trending-up');
  return [...measured, ...trend];
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------

/**
 * Parse and validate a self-reported token session from JSON.
 * @param {string} raw - JSON string from the agent
 * @returns {{ session: TokenSession|null, error: string|null }}
 */
export function parseSession(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { session: null, error: `Invalid JSON: ${e.message}` };
  }

  const required = ['totalTokens', 'contextTokens', 'completionTokens'];
  for (const key of required) {
    if (typeof parsed[key] !== 'number' || parsed[key] < 0) {
      return { session: null, error: `Missing or invalid field: ${key} (must be a non-negative number)` };
    }
  }

  return {
    session: {
      at: parsed.at || new Date().toISOString(),
      commit: 'dirty', // filled in by record()
      totalTokens: parsed.totalTokens,
      contextTokens: parsed.contextTokens,
      completionTokens: parsed.completionTokens,
      agent: parsed.agent || undefined,
      note: parsed.note || undefined,
    },
    error: null,
  };
}

/**
 * Record a new token session.
 * @param {string} rawJson
 * @returns {{ session: TokenSession|null, error: string|null }}
 */
export function recordSession(rawJson) {
  const { session, error } = parseSession(rawJson);
  if (error) return { session: null, error };

  const { sha, dirty } = currentGitState();
  session.commit = dirty || !sha ? 'dirty' : sha;

  const sessions = loadBudget();
  // Replace any existing dirty entry (one live snapshot at a time).
  if (session.commit === 'dirty') {
    const existing = sessions.filter((s) => s.commit !== 'dirty');
    existing.push(session);
    saveBudget(existing);
  } else {
    sessions.push(session);
    saveBudget(sessions);
  }

  return { session, error: null };
}

// ---------------------------------------------------------------------------
// Analysis — pure functions for the report and sensor findings
// ---------------------------------------------------------------------------

/**
 * Analyze sessions and return findings.
 * @param {TokenSession[]} sessions
 * @returns {{ findings: object[], stats: object }}
 */
export function analyzeSessions(sessions) {
  const findings = [];
  const cleanSessions = sessions.filter((s) => s.commit !== 'dirty');

  // Nothing to analyze yet.
  if (cleanSessions.length === 0) {
    return {
      findings,
      stats: {
        totalSessions: sessions.length,
        cleanSessions: 0,
        latestContext: null,
        avgContext: null,
        trend: [],
      },
    };
  }

  const latest = cleanSessions[cleanSessions.length - 1];
  const contextValues = cleanSessions.map((s) => s.contextTokens);
  const avgContext = Math.round(contextValues.reduce((a, b) => a + b, 0) / contextValues.length);

  // --- Finding 1: latest session context above threshold ---
  if (latest.contextTokens >= CRIT_THRESHOLD) {
    findings.push({
      ruleId: 'token-budget:context-critical',
      severity: 'high',
      title: `Latest session context is critically large (${latest.contextTokens.toLocaleString()} tokens)`,
      detail: `The always-loaded context (rulebook, skills, workspace map) has grown past the ${CRIT_THRESHOLD.toLocaleString()}-token critical threshold. The \`.agents/AGENTS.md\` rulebook alone is a known contributor — consider the slim rulebook proposal in docs/SLIM_RULEBOOK_PROPOSAL.md.`,
      evidence: sessionsToEvidence(cleanSessions),
    });
  } else if (latest.contextTokens >= WARN_THRESHOLD) {
    findings.push({
      ruleId: 'token-budget:context-warning',
      severity: 'medium',
      title: `Latest session context is large (${latest.contextTokens.toLocaleString()} tokens)`,
      detail: `The always-loaded context is above the ${WARN_THRESHOLD.toLocaleString()}-token warning threshold. Monitor the trend — if context keeps growing, the slim rulebook proposal in docs/SLIM_RULEBOOK_PROPOSAL.md should be prioritised.`,
      evidence: sessionsToEvidence(cleanSessions),
    });
  }

  // --- Finding 2: upward trend ---
  if (cleanSessions.length >= TREND_WINDOW) {
    const recentWindow = contextValues.slice(-TREND_WINDOW);
    const prevWindow = contextValues.slice(-TREND_WINDOW * 2, -TREND_WINDOW);

    if (prevWindow.length >= TREND_WINDOW) {
      const recentAvg = Math.round(recentWindow.reduce((a, b) => a + b, 0) / recentWindow.length);
      const prevAvg = Math.round(prevWindow.reduce((a, b) => a + b, 0) / prevWindow.length);

      // A 15%+ increase across windows is worth flagging.
      if (recentAvg > prevAvg * 1.15 && recentAvg >= WARN_THRESHOLD) {
        findings.push({
          ruleId: 'token-budget:context-trending-up',
          severity: 'medium',
          title: `Always-loaded context is trending upward (${prevAvg.toLocaleString()} → ${recentAvg.toLocaleString()} tokens avg)`,
          detail: `Over the last ${TREND_WINDOW * 2} sessions, the average context size grew ${Math.round(((recentAvg - prevAvg) / prevAvg) * 100)}%. The rulebook and agent instructions may be accumulating bloat — review recent additions to .agents/AGENTS.md and CLAUDE.md.`,
          evidence: sessionsToEvidence(cleanSessions),
        });
      }
    }
  }

  return {
    findings,
    stats: {
      totalSessions: sessions.length,
      cleanSessions: cleanSessions.length,
      latestContext: latest.contextTokens,
      avgContext,
      minContext: Math.min(...contextValues),
      maxContext: Math.max(...contextValues),
      trend: contextValues.slice(-TREND_WINDOW),
      lastRecordedAt: latest.at,
      latestTotal: latest.totalTokens,
      latestCompletion: latest.completionTokens,
    },
  };
}

function sessionsToEvidence(sessions) {
  return sessions.slice(-8).map((s) => ({
    file: `token-budget.json (session at ${s.at.slice(0, 10)})`,
    line: 0,
    snippet: `${s.contextTokens.toLocaleString()} context / ${s.totalTokens.toLocaleString()} total${s.note ? ` — ${s.note}` : ''}`,
  }));
}

// ---------------------------------------------------------------------------
// Sensor integration — callable from harness-status.mjs
// ---------------------------------------------------------------------------

/**
 * Generate harness-compatible findings from the current token budget.
 * Designed as a supplemental sensor in harness-status.mjs.
 *
 * @returns {object[]} — findings shaped like harness-status Finding[]
 */
export function senseTokenBudget() {
  const findings = combinedFindings(measureAlwaysLoaded(), loadBudget());
  return findings.map((f) => ({
    id: `repo-${f.ruleId.replace(':', '-')}`, // filesystem-safe: emit-tasks writes tasks/<id>.md
    ruleId: f.ruleId,
    type: 'token-budget',
    severity: f.severity,
    gate: 'manual-review',
    title: f.title,
    detail: f.detail,
    evidence: f.evidence,
  }));
}

// ---------------------------------------------------------------------------
// Terminal report
// ---------------------------------------------------------------------------

export function generateReport(opts = {}) {
  const { quiet = false } = opts;
  const lines = [];
  const sessions = loadBudget();
  const { stats } = analyzeSessions(sessions);
  const measurement = measureAlwaysLoaded();
  const findings = combinedFindings(measurement, sessions);

  if (quiet) {
    if (findings.length === 0) {
      lines.push(`${C.green}TOKEN-BUDGET: always-loaded context ≈${measurement.estTokens.toLocaleString()} tokens (measured) — below thresholds.${C.reset}`);
    } else {
      lines.push(`${C.red}TOKEN-BUDGET: ${findings.length} threshold(s) crossed (${findings.map((f) => f.severity).join(', ')}).${C.reset}`);
    }
    return { lines, allGreen: findings.length === 0 };
  }

  lines.push(`${C.bold}Token Budget${C.reset}`);
  lines.push('');

  const mColor = measurement.estTokens >= CRIT_THRESHOLD ? C.red
    : measurement.estTokens >= WARN_THRESHOLD ? C.yellow : C.green;
  lines.push(`  ${C.cyan}Always-loaded context (measured):${C.reset} ${mColor}≈${measurement.estTokens.toLocaleString()}${C.reset} tokens`);
  for (const f of measurement.files) {
    lines.push(`    ${C.dim}${f.path}: ${f.chars.toLocaleString()} chars ≈ ${f.estTokens.toLocaleString()} tokens${C.reset}`);
  }
  lines.push('');

  if (sessions.length === 0) {
    lines.push(`  ${C.dim}No self-reported sessions (optional; they feed the trend check).${C.reset}`);
  } else {
    lines.push(`  ${C.cyan}Sessions:${C.reset} ${stats.cleanSessions} recorded (${stats.totalSessions} total)`);
    if (stats.latestContext) {
      const ctxColor = stats.latestContext >= CRIT_THRESHOLD ? C.red
        : stats.latestContext >= WARN_THRESHOLD ? C.yellow : C.green;
      lines.push(`  ${C.cyan}Latest context:${C.reset} ${ctxColor}${stats.latestContext.toLocaleString()}${C.reset} tokens`);
      lines.push(`  ${C.cyan}Average context:${C.reset} ${stats.avgContext.toLocaleString()} tokens (min ${stats.minContext.toLocaleString()}, max ${stats.maxContext.toLocaleString()})`);
      lines.push(`  ${C.cyan}Latest total:${C.reset} ${stats.latestTotal.toLocaleString()} tokens (${stats.latestCompletion.toLocaleString()} completion)`);
    }

    if (stats.trend.length >= TREND_WINDOW) {
      const sparkline = stats.trend.map((v) => {
        if (v >= CRIT_THRESHOLD) return `${C.red}█${C.reset}`;
        if (v >= WARN_THRESHOLD) return `${C.yellow}█${C.reset}`;
        return `${C.green}█${C.reset}`;
      }).join('');
      lines.push(`  ${C.cyan}Trend (last ${stats.trend.length}):${C.reset} ${sparkline}`);
    }
  }

  lines.push('');

  // Findings
  if (findings.length === 0) {
    lines.push(`  ${C.green}✓${C.reset} No thresholds crossed. Context budget is healthy.`);
  } else {
    for (const f of findings) {
      const sevIcon = f.severity === 'high' ? `${C.red}✗${C.reset}` : `${C.yellow}⚠${C.reset}`;
      lines.push(`  ${sevIcon} [${f.severity.toUpperCase()}] ${f.title}`);
      lines.push(`      ${C.dim}${f.detail}${C.reset}`);
    }
  }

  lines.push('');
  lines.push(`${C.dim}Thresholds: warn at ${WARN_THRESHOLD.toLocaleString()}, critical at ${CRIT_THRESHOLD.toLocaleString()} context tokens (≈${CHARS_PER_TOKEN} chars/token).${C.reset}`);
  lines.push(`${C.dim}Budget file: ${relative(repoRoot, budgetPath)}${C.reset}`);

  return { lines, allGreen: findings.length === 0 };
}

export function generateJsonReport() {
  const sessions = loadBudget();
  const { stats } = analyzeSessions(sessions);
  const measurement = measureAlwaysLoaded();
  const findings = combinedFindings(measurement, sessions);
  return {
    generatedAt: new Date().toISOString(),
    thresholds: { warn: WARN_THRESHOLD, critical: CRIT_THRESHOLD },
    measurement,
    stats,
    findings,
    sessions: sessions.slice(-10), // last 10 for context
  };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  const doRecord = args.includes('--record');
  const json = args.includes('--json');
  const quiet = args.includes('--quiet');

  if (doRecord) {
    // Read JSON from stdin.
    const chunks = [];
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => {
      const raw = chunks.join('').trim();
      if (!raw) {
        console.error(`${C.red}Error: --record requires JSON on stdin.${C.reset}`);
        console.error(`Example: echo '{"totalTokens":45000,"contextTokens":12000,"completionTokens":8000}' | node scripts/token-budget.mjs --record`);
        process.exit(2);
      }

      const { session, error } = recordSession(raw);
      if (error) {
        console.error(`${C.red}Error: ${error}${C.reset}`);
        process.exit(2);
      }

      console.log(`${C.green}Recorded session${C.reset} at ${C.cyan}${session.at}${C.reset} — ` +
        `${session.contextTokens.toLocaleString()} context / ${session.totalTokens.toLocaleString()} total tokens.`);
      if (session.note) console.log(`${C.dim}Note: ${session.note}${C.reset}`);

      // Also show the report if not --quiet
      if (!quiet) {
        console.log('');
        const { lines } = generateReport();
        console.log(lines.join('\n'));
      }

      const findings = combinedFindings(measureAlwaysLoaded(), loadBudget());
      if (findings.length > 0) process.exit(1);
    });
    return;
  }

  // Report mode (no --record).
  if (json) {
    console.log(JSON.stringify(generateJsonReport(), null, 2));
  } else {
    const { lines, allGreen } = generateReport({ quiet });
    if (lines.length) console.log(lines.join('\n'));
    if (!allGreen) process.exit(1);
  }
}

const invokedDirectly = process.argv[1] && process.argv[1].endsWith('token-budget.mjs');
if (invokedDirectly) main();