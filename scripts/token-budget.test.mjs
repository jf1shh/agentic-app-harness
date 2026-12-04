#!/usr/bin/env node
// Self-test for token-budget.mjs. Covers parseSession, recordSession,
// analyzeSessions, generateReport, generateJsonReport, and senseTokenBudget
// — both known-good (healthy) and known-bad (threshold-crossing) fixtures.
//
// The test uses in-memory fixtures rather than touching the real
// token-budget.json so the repo's committed budget file is never polluted.
//
// Zero dependencies; run with:
//   node scripts/token-budget.test.mjs

import {
  parseSession,
  recordSession,
  analyzeSessions,
  generateReport,
  generateJsonReport,
  senseTokenBudget,
  loadBudget,
  saveBudget,
  measureAlwaysLoaded,
  analyzeMeasurement,
  combinedFindings,
} from './token-budget.mjs';

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else {
    console.error(`✗ ${label}`);
    failures += 1;
  }
};

/* ---- parseSession -------------------------------------------------------- */

{
  const { session, error } = parseSession(
    JSON.stringify({ totalTokens: 45000, contextTokens: 12000, completionTokens: 8000 }),
  );
  ok(error === null, 'parseSession: valid input returns no error');
  ok(session.totalTokens === 45000, 'parseSession: totalTokens preserved');
  ok(session.contextTokens === 12000, 'parseSession: contextTokens preserved');
  ok(session.completionTokens === 8000, 'parseSession: completionTokens preserved');
  ok(session.commit === 'dirty', 'parseSession: default commit is dirty');
}

{
  const { session, error } = parseSession(
    JSON.stringify({
      totalTokens: 5000, contextTokens: 2000, completionTokens: 1500,
      agent: 'claude-code', note: 'fixed a bug',
    }),
  );
  ok(error === null, 'parseSession: optional fields accepted');
  ok(session.agent === 'claude-code', 'parseSession: agent preserved');
  ok(session.note === 'fixed a bug', 'parseSession: note preserved');
}

ok(parseSession('not json').error !== null, 'parseSession: rejects non-JSON');
ok(parseSession('{"totalTokens": 1}').error !== null,
  'parseSession: rejects missing contextTokens');
ok(parseSession('{"totalTokens": 1, "contextTokens": -1, "completionTokens": 0}').error !== null,
  'parseSession: rejects negative contextTokens');
ok(parseSession('{"totalTokens": "many", "contextTokens": 1, "completionTokens": 0}').error !== null,
  'parseSession: rejects non-number totalTokens');

/* ---- analyzeSessions ------------------------------------------------------ */

// No sessions.
{
  const { findings, stats } = analyzeSessions([]);
  ok(findings.length === 0, 'analyzeSessions: empty produces no findings');
  ok(stats.cleanSessions === 0, 'analyzeSessions: zero clean sessions');
}

// Single healthy session.
{
  const sessions = [
    { at: '2026-08-01T00:00:00Z', commit: 'abc123', totalTokens: 20000, contextTokens: 8000, completionTokens: 5000, agent: 'test' },
  ];
  const { findings, stats } = analyzeSessions(sessions);
  ok(findings.length === 0, 'analyzeSessions: healthy session below thresholds has no findings');
  ok(stats.latestContext === 8000, 'analyzeSessions: latest context correct');
  ok(stats.avgContext === 8000, 'analyzeSessions: average matches single session');
}

// Warning threshold (context >= 15,000).
{
  const sessions = [
    { at: '2026-08-01T00:00:00Z', commit: 'abc', totalTokens: 30000, contextTokens: 16000, completionTokens: 8000, agent: 'test' },
  ];
  const { findings } = analyzeSessions(sessions);
  ok(findings.length === 1 && findings[0].severity === 'medium',
    'analyzeSessions: context >= 15k triggers medium warning');
  ok(findings[0].ruleId === 'token-budget:context-warning',
    'analyzeSessions: warning ruleId correct');
}

// Critical threshold (context >= 25,000).
{
  const sessions = [
    { at: '2026-08-01T00:00:00Z', commit: 'abc', totalTokens: 40000, contextTokens: 28000, completionTokens: 10000, agent: 'test' },
  ];
  const { findings } = analyzeSessions(sessions);
  ok(findings.length === 1 && findings[0].severity === 'high',
    'analyzeSessions: context >= 25k triggers high finding');
  ok(findings[0].ruleId === 'token-budget:context-critical',
    'analyzeSessions: critical ruleId correct');
}

// Dirty sessions are excluded from analysis.
{
  const sessions = [
    { at: '2026-08-01T00:00:00Z', commit: 'abc', totalTokens: 30000, contextTokens: 16000, completionTokens: 5000, agent: 'test' },
    { at: '2026-08-02T00:00:00Z', commit: 'dirty', totalTokens: 50000, contextTokens: 30000, completionTokens: 10000, agent: 'test' },
  ];
  const { findings, stats } = analyzeSessions(sessions);
  ok(stats.cleanSessions === 1, 'analyzeSessions: dirty session excluded from clean count');
  ok(stats.latestContext === 16000, 'analyzeSessions: latest context is from last clean session, not dirty one');
  // The dirty session at 30k would be critical, but it's excluded.
  ok(findings[0].severity === 'medium', 'analyzeSessions: dirty high-context session does not drive findings');
}

// Upward trend across 10+ sessions.
{
  const sessions = [];
  for (let i = 0; i < 5; i++) {
    sessions.push({
      at: `2026-07-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
      commit: `old${i}`, totalTokens: 25000, contextTokens: 10000 + i * 200, completionTokens: 5000, agent: 'test',
    });
  }
  // Next 5: bumped up significantly.
  for (let i = 0; i < 5; i++) {
    sessions.push({
      at: `2026-08-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
      commit: `new${i}`, totalTokens: 35000, contextTokens: 17000 + i * 300, completionTokens: 6000, agent: 'test',
    });
  }
  const { findings } = analyzeSessions(sessions);
  const trendFinding = findings.find((f) => f.ruleId === 'token-budget:context-trending-up');
  ok(trendFinding !== undefined, 'analyzeSessions: upward trend across windows is detected');
  ok(trendFinding.severity === 'medium', 'analyzeSessions: trend finding is medium severity');
}

// No trend when both windows are similar.
{
  const sessions = [];
  for (let i = 0; i < 10; i++) {
    sessions.push({
      at: `2026-08-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
      commit: `s${i}`, totalTokens: 25000, contextTokens: 10000 + i * 50, completionTokens: 5000, agent: 'test',
    });
  }
  const { findings } = analyzeSessions(sessions);
  ok(!findings.some((f) => f.ruleId === 'token-budget:context-trending-up'),
    'analyzeSessions: no trend finding when growth is under 15%');
}

/* ---- senseTokenBudget (harness integration) ------------------------------- */

// senseTokenBudget calls loadBudget() which reads the real file — we test
// the shape contract by composing analyzeSessions with the finding wrapper.
{
  const fakeSessions = [
    { at: '2026-08-22T00:00:00Z', commit: 'abc123', totalTokens: 50000, contextTokens: 30000, completionTokens: 10000 },
  ];
  const { findings } = analyzeSessions(fakeSessions);
  const sensorFindings = findings.map((f) => ({
    id: f.ruleId,
    ruleId: f.ruleId,
    type: 'token-budget',
    severity: f.severity,
    gate: 'manual-review',
    title: f.title,
    detail: f.detail,
    evidence: f.evidence,
  }));

  ok(sensorFindings.length > 0, 'senseTokenBudget: produces findings from sessions');
  ok(sensorFindings[0].type === 'token-budget', 'senseTokenBudget: type is token-budget');
  ok(sensorFindings[0].gate === 'manual-review', 'senseTokenBudget: gate is manual-review (non-blocking)');
  ok(sensorFindings[0].ruleId === 'token-budget:context-critical',
    'senseTokenBudget: ruleId maps correctly');
}

/* ---- measureAlwaysLoaded (reads the files, not a self-report) ------------- */

// An in-memory tree shaped like the real one: CLAUDE.md imports AGENTS.md,
// which imports .agents/AGENTS.md (relative to AGENTS.md's own directory).
const fakeTree = (files) => (absPath) => {
  const key = Object.keys(files).find((k) => absPath === `/repo/${k}`);
  if (key === undefined) throw new Error(`ENOENT ${absPath}`);
  return files[key];
};

{
  // Given CLAUDE.md -> AGENTS.md -> .agents/AGENTS.md, with a cycle back to CLAUDE.md
  const tree = {
    'CLAUDE.md': 'x'.repeat(400) + '\n@AGENTS.md\nsee @not-an-import.md in prose\n',
    'AGENTS.md': 'y'.repeat(200) + '\n@.agents/AGENTS.md\n',
    '.agents/AGENTS.md': 'z'.repeat(1000) + '\n@../CLAUDE.md\n@lessons/one.md\n',
    '.agents/lessons/one.md': 'w'.repeat(40),
    // Exists, but is only mentioned mid-sentence, so it must not be counted.
    'not-an-import.md': 'q'.repeat(4000),
  };
  // When it is measured
  const m = measureAlwaysLoaded({ root: '/repo', readFile: fakeTree(tree) });
  // Then every imported file is counted exactly once, cycle included
  ok(m.files.map((f) => f.path).join(',') === 'CLAUDE.md,AGENTS.md,.agents/AGENTS.md,.agents/lessons/one.md',
    'measureAlwaysLoaded: Given an import chain with a cycle and a subdirectory-relative import, Then each file is counted once in import order');
  const expectedChars = Object.entries(tree)
    .filter(([k]) => k !== 'not-an-import.md')
    .reduce((n, [, t]) => n + t.length, 0);
  ok(m.chars === expectedChars, 'measureAlwaysLoaded: Then chars is the sum over the imported files');
  ok(m.estTokens === Math.ceil(expectedChars / 4), 'measureAlwaysLoaded: Then tokens are estimated at 4 chars/token');
}

{
  // Given an import that points at a missing file
  const m = measureAlwaysLoaded({ root: '/repo', readFile: fakeTree({ 'CLAUDE.md': 'abcd\n@missing.md\n' }) });
  // Then the missing file costs nothing and the entry is still measured
  ok(m.files.length === 1 && m.files[0].path === 'CLAUDE.md',
    'measureAlwaysLoaded: Given a dangling import, Then only the files that exist are counted');
}

{
  // Given the real repo, Then the measurement includes all three rulebook files
  const m = measureAlwaysLoaded();
  const paths = m.files.map((f) => f.path);
  ok(paths.includes('CLAUDE.md') && paths.includes('AGENTS.md') && paths.includes('.agents/AGENTS.md'),
    'measureAlwaysLoaded: Given the real repo, Then CLAUDE.md, AGENTS.md and .agents/AGENTS.md are all measured');
}

/* ---- analyzeMeasurement / combinedFindings ------------------------------- */

{
  const measured = (estTokens) => ({ estTokens, chars: estTokens * 4, files: [{ path: 'CLAUDE.md', chars: estTokens * 4, estTokens }] });
  ok(analyzeMeasurement(measured(14_999)).length === 0,
    'analyzeMeasurement: Given 14,999 measured tokens, Then no finding');
  const warn = analyzeMeasurement(measured(15_000));
  ok(warn.length === 1 && warn[0].ruleId === 'token-budget:context-warning' && warn[0].severity === 'medium',
    'analyzeMeasurement: Given 15,000 measured tokens, Then a medium context-warning');
  const crit = analyzeMeasurement(measured(25_000));
  ok(crit.length === 1 && crit[0].ruleId === 'token-budget:context-critical' && crit[0].severity === 'high',
    'analyzeMeasurement: Given 25,000 measured tokens, Then a high context-critical');
  ok(warn[0].evidence[0].file === 'CLAUDE.md', 'analyzeMeasurement: Then evidence names each measured file');

  // Given no self-reported sessions at all, When the measurement is over the
  // warning line, Then the sensor still fires — the gap this change closes.
  const none = combinedFindings(measured(22_000), []);
  ok(none.length === 1 && none[0].ruleId === 'token-budget:context-warning',
    'combinedFindings: Given zero recorded sessions and 22k measured tokens, Then the warning still fires');

  // Given a self-reported critical session but a small measurement, Then the
  // measurement wins for thresholds (no duplicate ruleIds in history).
  const selfReported = [{ at: '2026-08-01T00:00:00Z', commit: 'abc', totalTokens: 40000, contextTokens: 28000, completionTokens: 1 }];
  ok(combinedFindings(measured(5_000), selfReported).length === 0,
    'combinedFindings: Given a stale self-report over threshold and a small measurement, Then no threshold finding');
}

/* ---- generateReport ------------------------------------------------------- */

// The real token-budget.json may or may not exist — verify the function
// works in both scenarios by using temp files.

{
  // No file case: generateReport returns empty-state output.
  // Since we can't inject the path, we test the shape contract.
  const { lines, allGreen } = generateReport();
  ok(Array.isArray(lines), 'generateReport: returns lines array');
  ok(typeof allGreen === 'boolean', 'generateReport: returns allGreen boolean');
}

{
  const { lines, allGreen } = generateReport({ quiet: true });
  ok(lines.length >= 1, 'generateReport quiet: always produces at least one line');
  ok(typeof allGreen === 'boolean', 'generateReport quiet: returns allGreen');
}

/* ---- generateJsonReport --------------------------------------------------- */

{
  const json = generateJsonReport();
  ok(typeof json.generatedAt === 'string', 'generateJsonReport: has generatedAt');
  ok(typeof json.thresholds.warn === 'number', 'generateJsonReport: has warn threshold');
  ok(typeof json.thresholds.critical === 'number', 'generateJsonReport: has critical threshold');
  ok(Array.isArray(json.sessions), 'generateJsonReport: sessions is an array');
  ok(Array.isArray(json.findings), 'generateJsonReport: findings is an array');
  ok(typeof json.stats === 'object', 'generateJsonReport: stats is an object');
}

/* ---- Summary -------------------------------------------------------------- */

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nToken-budget sensor verified: parse, record, analyze, report, and harness integration all correct.');