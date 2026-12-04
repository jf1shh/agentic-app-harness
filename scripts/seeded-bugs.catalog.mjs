/**
 * Seeded-bug catalog for scripts/seeded-bug-benchmark.mjs.
 *
 * Every entry re-introduces ONE defect this repo has already shipped or
 * written a lesson about, against the current tree, so the benchmark can
 * record which gate (if any) would stop it today. A seed is a list of exact
 * text edits; each `find` must occur exactly once in its file, or the seed is
 * reported as `stale` instead of being silently skipped. When code moves,
 * re-anchor the seed rather than deleting it.
 *
 * Fields:
 *   id        stable kebab-case id (results are keyed by it)
 *   category  'guardrail' | 'pr-41' | 'september-review' | 'lesson'
 *   source    where the bug came from: a lesson file, PR, or review row
 *   bug       one sentence: what the defect does to a user or reviewer
 *   edits     [{ file, find, replace }] or [{ file, deleteFrom, deleteTo }]
 *             (deleteFrom..deleteTo removes the text from the start of
 *             deleteFrom up to, but not including, deleteTo)
 *
 * Seeds may not carry a literal credential: check-secrets.mjs scans this file
 * like any other added line, so the secret seed assembles its key at runtime.
 */

const L = (slug) => `.agents/lessons/${slug}.md`;
const FAKE_AWS_KEY_ID = ['AKIA', 'Q7RT', 'X2MN', 'B4VK', 'P9LZ'].join('');

export const SEEDS = [
  // ---------------------------------------------------------------------------
  // Guardrail lessons: the line-level regressions harness-status.mjs exists for.
  // These are the cases the harness was designed around, so they are reported
  // separately and never folded silently into the headline rate.
  // ---------------------------------------------------------------------------
  {
    id: 'guardrail-viewport-no-zoom',
    category: 'guardrail',
    source: L('viewport-no-zoom'),
    bug: 'Viewport disables pinch zoom, failing WCAG 1.4.4 on phones.',
    edits: [{
      file: 'projects/portfolio-hub/index.html',
      find: 'initial-scale=1.0, viewport-fit=cover',
      replace: 'initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover',
    }],
  },
  {
    id: 'guardrail-explicit-any',
    category: 'guardrail',
    source: L('explicit-any'),
    bug: 'Storage boundary typed as any, so a malformed store reaches the parser unchecked.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/storage.ts',
      find: 'export function loadPlannerState(storage: StorageLike): RestoreResult {',
      replace: 'export function loadPlannerState(storage: any): RestoreResult {',
    }],
  },
  {
    id: 'guardrail-root-service-worker',
    category: 'guardrail',
    source: L('root-service-worker'),
    bug: 'Service worker registered at /sw.js, which 404s under the Pages subpath.',
    edits: [{
      file: 'projects/mood-diner/index.html',
      find: "navigator.serviceWorker.register(baseUrl + 'sw.js')",
      replace: "navigator.serviceWorker.register('/sw.js')",
    }],
  },
  {
    id: 'guardrail-pbkdf2-salt-buffer',
    category: 'guardrail',
    source: L('pbkdf2-salt-buffer'),
    bug: 'PBKDF2 salt passed as the backing ArrayBuffer, which throws under Node 20 WebCrypto.',
    edits: [{
      file: 'projects/legal-financial-rag/src/lib/security/encryption.ts',
      find: 'salt: saltBuffer as unknown as BufferSource,',
      replace: 'salt: saltBytes.buffer as unknown as BufferSource,',
    }],
  },
  {
    id: 'guardrail-responsive-grid',
    category: 'guardrail',
    source: L('responsive-grid'),
    bug: 'Inline two-column grid that cannot collapse on a phone.',
    edits: [{
      file: 'projects/portfolio-hub/src/components/SpecModal.tsx',
      find: "gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '1rem', marginBottom: '1.5rem'",
      replace: "gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem'",
    }],
  },
  {
    id: 'guardrail-capacitor-absolute-base',
    category: 'guardrail',
    source: L('capacitor-absolute-base'),
    bug: 'Hardcoded Pages subpath as the bundler base; the Android WebView boots to a white screen.',
    edits: [{
      file: 'projects/mood-diner/vite.config.ts',
      find: "base: process.env.NODE_ENV === 'production' ? './' : '/',",
      replace: "base: process.env.NODE_ENV === 'production' ? '/agentic-app-harness/mood-diner/' : '/',",
    }],
  },
  {
    id: 'guardrail-no-op-assertion',
    category: 'guardrail',
    source: L('no-op-assertion'),
    bug: 'An expect() with no matcher, which asserts nothing.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/format.test.ts',
      find: "    expect(formatCents(0)).toBe('$0');",
      replace: '    expect(formatCents(0));',
    }],
  },
  {
    id: 'guardrail-unpinned-deps',
    category: 'guardrail',
    source: L('unpinned-deps'),
    bug: 'Caret range on react, so a fresh install can drift from the tested version.',
    edits: [{
      file: 'projects/portfolio-hub/package.json',
      find: '"react": "19.3.0",',
      replace: '"react": "^19.3.0",',
    }],
  },
  {
    id: 'guardrail-ease-in-on-enter',
    category: 'guardrail',
    source: L('ease-in-on-enter'),
    bug: 'Enter transition uses ease-in and feels sluggish.',
    edits: [{
      file: 'projects/travel-packing-app/src/components/WardrobeManager.tsx',
      find: '<button className="btn-secondary" onClick={onClose}',
      replace: '<button className="btn-secondary ease-in" onClick={onClose}',
    }],
  },
  {
    id: 'guardrail-text-truncate-missing',
    category: 'guardrail',
    source: L('text-truncate-missing'),
    bug: 'Text clipped by overflow-hidden + whitespace-nowrap with no ellipsis.',
    edits: [{
      file: 'projects/travel-packing-app/src/components/WardrobeManager.tsx',
      find: '        className="glass-panel"',
      replace: '        className="glass-panel overflow-hidden whitespace-nowrap"',
    }],
  },

  // ---------------------------------------------------------------------------
  // PR #41 (.agents/AGENTS.md §9): the PR the §9 rules were written against.
  // ---------------------------------------------------------------------------
  {
    id: 'pr41-enum-widened-without-consumers',
    category: 'pr-41',
    source: '.agents/AGENTS.md §9.2 (PR #41)',
    bug: 'CareTypeSchema gains a member; no consumer (labels, cost data, dropdown) is visited.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/schemas.ts',
      find: "  'adult_day_care',\n",
      replace: "  'adult_day_care',\n  'continuing_care_retirement',\n",
    }],
  },
  {
    id: 'pr41-label-record-missing-member',
    category: 'pr-41',
    source: '.agents/AGENTS.md §9.2 (PR #41, costOfCare.ts)',
    bug: 'A care type loses its label, so the methodology panel calls toLowerCase() on undefined.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/data/costOfCare.ts',
      find: "  independent_living: 'Independent living (community with an entry fee)',\n",
      replace: '',
    }],
  },
  {
    id: 'pr41-tautological-type-tripwire',
    category: 'pr-41',
    source: '.agents/AGENTS.md §9.4 (PR #41, buyin.test.ts)',
    bug: 'A "drift tripwire" that annotates a type against itself and can never fail.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/engine/buyin.test.ts',
      find: "import type { BuyInContract, CareScenario, Plan } from '../schemas';\n",
      replace: "import type { BuyInContract, CareScenario, Plan } from '../schemas';\n" +
        "import { PlanSchema } from '../schemas';\n" +
        'export const _: typeof PlanSchema = undefined as unknown as typeof PlanSchema;\n',
    }],
  },

  // ---------------------------------------------------------------------------
  // September 6 review (docs/monorepo-hardening.md): each fix reverted in
  // isolation, with the regression test that fix added still in place. The
  // review found these while the harness scan printed 0 findings.
  // ---------------------------------------------------------------------------
  {
    id: 'sept-elder-stale-save-overwrites-newer',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (Elder Care overlapping async writes)',
    bug: 'A slow encrypted save lands after a newer save or an erase and overwrites it.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/storage.ts',
      find: 'if (writeVersions.get(storage) === version) storage.setItem(PLANNER_STATE_KEY, payload);',
      replace: 'storage.setItem(PLANNER_STATE_KEY, payload);',
    }],
  },
  {
    id: 'sept-elder-unreadable-plan-overwritten',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (Elder Care overwrote unreadable stored plans)',
    bug: 'Autosave runs after a failed restore and replaces the unreadable plan with defaults.',
    edits: [{
      file: 'projects/elder-care-planner/src/app/page.tsx',
      find: '    if (!restored || restoreFailed) return;\n    const storage = browserStorage();\n    if (!storage) return;\n    const timer',
      replace: '    if (!restored) return;\n    const storage = browserStorage();\n    if (!storage) return;\n    const timer',
    }],
  },
  {
    id: 'sept-elder-competing-device-keys',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (competing first-use tabs)',
    bug: 'A late first-use tab replaces the stored device key, so plans saved under the winner stop decrypting.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/planEncryption.ts',
      find: '      selected = (request.result as CryptoKey | undefined) ?? candidate;\n      if (!request.result) store.put(candidate, KEY_ID);',
      replace: '      selected = candidate;\n      store.put(candidate, KEY_ID);',
    }],
  },
  {
    id: 'sept-mood-throwing-storage-getter',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (MoodDiner throwing localStorage property)',
    bug: 'Reading window.localStorage throws when storage is blocked and the app crashes.',
    edits: [{
      file: 'projects/mood-diner/src/lib/storage.ts',
      find: '  try { return acquire(); } catch { return sessionStorage; }',
      replace: '  return acquire();',
    }],
  },
  {
    id: 'sept-lexivault-audit-chain-fork',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (LexiVault concurrent audit actions)',
    bug: 'Every audit entry links to the genesis entry, so the hash chain forks.',
    edits: [{
      file: 'projects/legal-financial-rag/src/lib/security/auditAppender.ts',
      find: '      previous = entry;\n',
      replace: '',
    }],
  },
  {
    id: 'sept-lexivault-fingerprint-unbound',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (LexiVault response fingerprint)',
    bug: 'The response fingerprint ignores the answer and citations, so altered content keeps its hash.',
    edits: [{
      file: 'projects/legal-financial-rag/src/lib/rag/queryProcessor.ts',
      find: '    JSON.stringify({ queryId, queryText, answerText, citations })',
      replace: '    `${queryId}:${queryText}:${citations.length}`',
    }],
  },
  {
    id: 'sept-recipe-raw-query-in-url',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (recipe search raw query in URL)',
    bug: 'Search text goes into the request URL unencoded, so & or # rewrites the query.',
    edits: [{
      file: 'projects/smart-recipe-app/src/lib/mealSearch.ts',
      find: 'search.php?s=${encodeURIComponent(query.trim())}',
      replace: 'search.php?s=${query.trim()}',
    }],
  },
  {
    id: 'sept-recipe-seed-array-shared',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (Smart Recipe mutated shared seed arrays)',
    bug: 'Callers receive the seed array itself, so a failed save still changes the fallback catalog.',
    edits: [{
      file: 'projects/smart-recipe-app/src/lib/data.ts',
      find: '  if (!raw) return structuredClone(fallback);',
      replace: '  if (!raw) return fallback;',
    }],
  },
  {
    id: 'sept-recipe-write-failure-swallowed',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (Smart Recipe swallowed write failures)',
    bug: 'A failed inventory write reports success, so the UI claims a save that never happened.',
    edits: [{
      file: 'projects/smart-recipe-app/src/lib/data.ts',
      find: "    localStorage.setItem('smart_recipe_inventory', JSON.stringify(inventory));\n    return true;\n  } catch { return false; }",
      replace: "    localStorage.setItem('smart_recipe_inventory', JSON.stringify(inventory));\n  } catch { /* ignore */ }\n  return true;",
    }],
  },
  {
    id: 'sept-audit-failure-reported-clean',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (failed audits labeled clean)',
    bug: 'An app whose npm audit failed is reported as clean in the JSON summary.',
    edits: [{
      file: 'scripts/security-smoke.mjs',
      find: '      clean: !r.auditFailed && !r.timedOut && r.advisories.length === 0,',
      replace: '      clean: r.advisories.length === 0,',
    }],
  },
  {
    id: 'sept-audit-failure-exit-zero',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (failed audits labeled clean)',
    bug: 'security-smoke exits 0 when every audit failed, so CI reads an unscanned tree as safe.',
    edits: [{
      file: 'scripts/security-smoke.mjs',
      find: '  if (results.length === 0 || results.some((r) => r.auditFailed || r.timedOut)) process.exit(2);\n',
      replace: '',
    }],
  },
  {
    id: 'sept-preview-server-malformed-url',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (preview server crash on malformed URL)',
    bug: 'A malformed percent-encoded URL throws inside the request handler and kills the preview server.',
    edits: [{
      file: 'scripts/serve-dist.mjs',
      find: "    let path;\n    try { path = decodeURIComponent(new URL(req.url, `http://localhost:${port}`).pathname); }\n    catch {\n      res.writeHead(400, { 'Content-Type': 'text/plain' });\n      return res.end('invalid URL');\n    }\n",
      replace: '    let path = decodeURIComponent(new URL(req.url, `http://localhost:${port}`).pathname);\n',
    }],
  },
  {
    id: 'sept-release-unknown-app',
    category: 'september-review',
    source: 'docs/monorepo-hardening.md (release inputs substituted into shell)',
    bug: 'Release metadata accepts any app name from the tag and writes it to GITHUB_OUTPUT.',
    edits: [{
      file: 'scripts/release-metadata.mjs',
      find: "  if (!Object.hasOwn(OUTPUTS, app)) throw new Error('Unknown release app');\n",
      replace: '',
    }],
  },

  // ---------------------------------------------------------------------------
  // Other LEARN lessons (.agents/AGENTS.md §6), prose and gate-backed alike.
  // ---------------------------------------------------------------------------
  {
    id: 'lesson-json-parse-null',
    category: 'lesson',
    source: L('json-parse-null-succeeds-so-a-try-catch-around-the-parse-is'),
    bug: 'A stored "null" parses fine and reaches render as the checked-items map.',
    edits: [{
      file: 'projects/travel-packing-app/src/services/groupSync.ts',
      find: '  return isCheckedItemsMap(parsed) ? parsed : {};',
      replace: '  return parsed as Record<string, boolean>;',
    }],
  },
  {
    id: 'lesson-localstorage-throws-in-provider',
    category: 'lesson',
    source: L('localstorage-throws-it-does-not-merely-return-null-and-a'),
    bug: 'A storage read throws SecurityError at the root provider and blanks the app.',
    edits: [{
      file: 'projects/mood-diner/src/lib/monetization/monetizationStorage.ts',
      find: 'function safeGet(storage: StorageLike, key: string): string | null {\n  try {\n    return storage.getItem(key);\n  } catch {\n    return null;\n  }\n}',
      replace: 'function safeGet(storage: StorageLike, key: string): string | null {\n  return storage.getItem(key);\n}',
    }],
  },
  {
    id: 'lesson-nan-credit-balance-persists',
    category: 'lesson',
    source: L('localstorage-throws-it-does-not-merely-return-null-and-a'),
    bug: 'A corrupt credit count parses to NaN and locks the user out across reloads.',
    edits: [{
      file: 'projects/mood-diner/src/lib/monetization/monetizationStorage.ts',
      find: '  const result = CreditBalanceSchema.safeParse(Number(raw));\n  return result.success ? result.data : DAILY_FREE_CREDITS;',
      replace: '  return Number.parseInt(raw, 10);',
    }],
  },
  {
    id: 'lesson-pagehide-flush-removed',
    category: 'lesson',
    source: L('a-debounced-autosave-loses-the-last-thing-typed'),
    bug: 'The last edit before closing the tab is lost because nothing flushes the debounced save.',
    edits: [{
      file: 'projects/elder-care-planner/src/app/page.tsx',
      find: "    window.addEventListener('pagehide', flushSync);",
      replace: '',
    }],
  },
  {
    id: 'lesson-guardrail-predicate-neutered',
    category: 'lesson',
    source: '.agents/AGENTS.md §8 (guardrails are self-tested so the gate cannot silently rot)',
    bug: 'A guardrail keeps its id and lesson but its predicate can never match.',
    edits: [{
      file: 'scripts/harness-status.mjs',
      find: '    test: (line) => /salt[A-Za-z0-9_]*\\.buffer\\b/.test(line),',
      replace: '    test: () => false,',
    }],
  },
  {
    id: 'lesson-guardrail-deleted',
    category: 'lesson',
    source: 'scripts/check-guardrail-integrity.mjs (who guards the guards)',
    bug: 'A guardrail is removed from GUARDRAILS outright.',
    edits: [{
      file: 'scripts/harness-status.mjs',
      deleteFrom: "  {\n    id: 'ease-in-on-enter',",
      deleteTo: "  {\n    id: 'text-truncate-missing',",
    }],
  },
  {
    id: 'lesson-loop-stats-not-regenerated',
    category: 'lesson',
    source: L('the-rulebook-s-lesson-count-is-load-bearing-data-not'),
    bug: 'A lesson is added to the rulebook index without regenerating the portfolio loop stats.',
    edits: [{
      file: '.agents/AGENTS.md',
      find: '- **Format a Total and Its Parts at the Same Precision**',
      replace: '- **Seeded Benchmark Lesson** — see [`.agents/lessons/format-a-total-and-its-parts-at-the-same-precision.md`](lessons/format-a-total-and-its-parts-at-the-same-precision.md).\n- **Format a Total and Its Parts at the Same Precision**',
    }],
  },
  {
    id: 'lesson-split-react-peer-set',
    category: 'lesson',
    source: L('a-dependency-bump-is-only-safe-if-its-peers-move-with-it'),
    bug: 'react and react-dom land on different majors in one app.',
    edits: [{
      file: 'projects/portfolio-hub/package.json',
      find: '"react-dom": "19.3.0",',
      replace: '"react-dom": "18.3.1",',
    }],
  },
  {
    id: 'lesson-committed-credential',
    category: 'lesson',
    source: '.agents/AGENTS.md §11 (no secrets in source)',
    bug: 'A cloud access key id is committed in source.',
    edits: [{
      file: 'projects/elder-care-planner/src/lib/format.ts',
      find: ' * Display formatting.\n',
      replace: ` * Display formatting.\n * Seeded: ${FAKE_AWS_KEY_ID}\n`,
    }],
  },
];
