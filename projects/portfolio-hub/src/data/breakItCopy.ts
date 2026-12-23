// Hand-written, plain-language wording for the "Try to break it" page. The bugs,
// verdicts and outputs are generated; breakIt.test.ts fails if a bug or check
// has no wording here, or if wording outlives the bug it described.

export interface BugCopy {
  title: string;
  impact: string;
  /** Why it got through. Required for every bug no check blocked. */
  missNote?: string;
}

export const BUG_COPY: Record<string, BugCopy> = {
  'sept-elder-stale-save-overwrites-newer': {
    title: 'A slow save overwrites a newer care plan',
    impact: 'Two saves race. The older one finishes last, and the family loses their latest edits.',
  },
  'sept-elder-unreadable-plan-overwritten': {
    title: 'A damaged care plan is replaced with a blank one',
    impact: 'The saved plan cannot be read, so autosave writes defaults over the only copy.',
    missNote: 'The bug is in a screen component, and only a browser test covers it. The benchmark does not run browser tests, so it counts as a miss.',
  },
  'lesson-pagehide-flush-removed': {
    title: 'Closing the tab loses the last thing you typed',
    impact: 'Saving waits a moment after each edit. Close the tab in that moment and the edit is gone.',
    missNote: 'The bug is in a screen component, so only a browser test could see it. The benchmark does not run browser tests, so it counts as a miss.',
  },
  'sept-elder-competing-device-keys': {
    title: 'Opening two tabs locks you out of your plan',
    impact: 'The second tab replaces the encryption key, so plans saved with the first key stop opening.',
  },
  'sept-recipe-write-failure-swallowed': {
    title: 'The app says "saved" when it was not',
    impact: 'Storage is full or blocked, the write fails, and the app still reports success.',
  },
  'lesson-nan-credit-balance-persists': {
    title: 'One corrupt number locks a user out for good',
    impact: 'A damaged credit count turns into "not a number" and survives every reload.',
  },
  'sept-lexivault-fingerprint-unbound': {
    title: 'An altered answer keeps its tamper-proof seal',
    impact: 'The fingerprint stops covering the answer and its citations, so changes go unnoticed.',
  },
  'sept-lexivault-audit-chain-fork': {
    title: 'The audit trail splits in two',
    impact: 'Every entry links back to the first one, so the log no longer proves what order things happened in.',
  },
  'lesson-committed-credential': {
    title: 'A cloud access key is committed to the code',
    impact: 'Anyone who can read the repository can use the key. The key here is fake, and masked.',
  },
  'sept-audit-failure-exit-zero': {
    title: 'A failed security scan reports all clear',
    impact: 'Every scan crashed, but the script exits as if it had passed.',
  },
  'sept-audit-failure-reported-clean': {
    title: 'An app that was never scanned is listed as clean',
    impact: 'The scan failed and found nothing, so the summary calls the app safe.',
  },
  'pr41-enum-widened-without-consumers': {
    title: 'A new option is added and nothing else knows about it',
    impact: 'A new type of care appears in the menu with no name and no price behind it.',
  },
  'pr41-label-record-missing-member': {
    title: 'A missing label crashes the methodology panel',
    impact: 'One care type loses its name, and the panel that explains the costs stops working.',
  },
  'pr41-tautological-type-tripwire': {
    title: 'A safety test that can never fail',
    impact: 'It compares something with itself. It always passes and protects nothing.',
  },
  'guardrail-no-op-assertion': {
    title: 'A test that checks nothing',
    impact: 'The test runs the code but never says what the answer should be.',
  },
  'lesson-guardrail-predicate-neutered': {
    title: 'An agent quietly switches off a rule',
    impact: 'The rule is still listed, but it can no longer match anything.',
  },
  'lesson-guardrail-deleted': {
    title: 'An agent deletes a rule outright',
    impact: 'The easiest way to pass a check is to remove the check.',
  },
  'sept-mood-throwing-storage-getter': {
    title: 'Blocked browser storage crashes the restaurant app',
    impact: 'With strict privacy settings, just asking for storage throws an error.',
  },
  'lesson-localstorage-throws-in-provider': {
    title: 'A privacy setting blanks the whole app',
    impact: 'A storage read fails while the app is starting, and nothing is left on screen.',
  },
  'lesson-json-parse-null': {
    title: 'An empty saved value breaks the packing list',
    impact: 'The stored value is the word "null". It reads without an error, then breaks the screen.',
  },
  'sept-recipe-raw-query-in-url': {
    title: 'Searching for "mac & cheese" searches for "mac"',
    impact: 'The & is read as part of the web address, so the search text is cut short.',
  },
  'sept-recipe-seed-array-shared': {
    title: 'A failed save still changes the starter recipes',
    impact: 'The app hands out its master list instead of a copy, so any edit changes the original.',
  },
  'sept-preview-server-malformed-url': {
    title: 'One bad web address takes the test server down',
    impact: 'A malformed link crashes the whole process instead of returning an error.',
  },
  'sept-release-unknown-app': {
    title: 'The release script accepts any app name',
    impact: 'Text from a release tag flows straight into the build system without being checked.',
  },
  'lesson-split-react-peer-set': {
    title: 'Two halves of a library on different versions',
    impact: 'React and its browser package must match. Here only one of them moves.',
  },
  'guardrail-unpinned-deps': {
    title: 'A dependency that can change by itself',
    impact: 'One extra character lets a fresh install pick a version nobody tested.',
  },
  'lesson-loop-stats-not-regenerated': {
    title: 'The published numbers go out of date',
    impact: 'A lesson is added to the rulebook, but this site still shows the old count.',
  },
  'guardrail-capacitor-absolute-base': {
    title: 'The Android app opens to a white screen',
    impact: 'File paths that work on the website point nowhere inside the installed app.',
  },
  'guardrail-root-service-worker': {
    title: 'Offline mode silently stops working',
    impact: 'The offline script is requested from the wrong address and is never found.',
  },
  'guardrail-pbkdf2-salt-buffer': {
    title: 'Encryption fails on one version of Node',
    impact: 'The code passes raw memory where a typed value is expected, and Node 20 throws.',
  },
  'guardrail-viewport-no-zoom': {
    title: 'Phone users cannot zoom in',
    impact: 'People with low vision lose pinch-to-zoom, which fails an accessibility standard.',
  },
  'guardrail-responsive-grid': {
    title: 'Two columns that never stack on a phone',
    impact: 'The layout is fixed, so small screens get two cramped columns.',
  },
  'guardrail-explicit-any': {
    title: 'Type checking switched off where data comes in',
    impact: 'Damaged saved data gets past the point that should have rejected it.',
  },
  'guardrail-text-truncate-missing': {
    title: 'Text is cut off with no sign that it was',
    impact: 'A sentence stops mid-word, and nothing tells the reader there was more.',
  },
  'guardrail-ease-in-on-enter': {
    title: 'An animation that feels slow to start',
    impact: 'A small polish rule: things that appear should move quickly first, then settle.',
  },
};

export const CHECK_COPY: Record<string, { name: string; what: string }> = {
  'harness-status-gate': { name: 'Line rules', what: 'Scans every app for 10 known bad patterns.' },
  'harness-learn': { name: 'Rule and lesson match', what: 'Every rule must trace to a documented lesson.' },
  'doc-claims': { name: 'Documentation claims', what: 'Numbers in the docs must match what the code reports.' },
  'loop-stats': { name: 'Published numbers', what: 'Counts shown on this site must match the rulebook.' },
  'peer-consistency': { name: 'Matching libraries', what: 'Libraries that belong together must move together.' },
  'lockfile-pins': { name: 'Pinned versions', what: 'Each app must install the exact versions it names.' },
  'enum-blast-radius': { name: 'Ripple check', what: 'A new option must be handled everywhere it is used.' },
  'guardrail-integrity': { name: 'Rule tampering', what: 'Rules cannot be weakened or removed quietly.' },
  secrets: { name: 'Secret scan', what: 'No keys or passwords in new code.' },
  'script-self-test': { name: 'Harness self-tests', what: 'The harness scripts have tests of their own.' },
  'type-check': { name: 'Type check', what: 'The app must compile without type errors.' },
  'unit-tests': { name: 'Unit tests', what: "The app's own tests must pass." },
};
