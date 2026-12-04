# Seeded-bug benchmark

The September 6 review ([monorepo-hardening.md](monorepo-hardening.md)) found real persistence,
audit and release bugs while `harness-status.mjs` printed **0 findings, 0 blocking**. A green
scan shows the defined rules found nothing. It does not show how much of the defect space those
rules cover. This benchmark measures that coverage.

`node scripts/seeded-bug-benchmark.mjs` takes every bug in
[`scripts/seeded-bugs.catalog.mjs`](../scripts/seeded-bugs.catalog.mjs) and re-introduces it
alone into a throwaway git worktree of `HEAD`. It commits the change, runs the gates, and records
which gates went red. The results are committed in
[`seeded-bug-benchmark.json`](seeded-bug-benchmark.json).

## Current result

Run at `3278f7c` (master with #422 and #423 merged) on Node 22, 35 seeds, every gate green on
the unmodified tree. The first run, at `cd48c22`, gave the same numbers:

<!-- doc-claim: cmd="node scripts/seeded-bug-benchmark.mjs --rate" -->
Overall catch rate: **88.6%** (31 of 35 seeds stopped by at least one blocking gate).

| Seeds | Count | Caught | Rate |
| --- | ---: | ---: | ---: |
| Guardrail lessons (one per `GUARDRAILS` entry) | 10 | 10 | 100% |
| PR #41 (§9) | 3 | 3 | 100% |
| September 6 review fixes, each reverted | 13 | 10 | 76.9% |
| Other LEARN lessons | 9 | 8 | 88.9% |
| **All** | **35** | **31** | **88.6%** |

The headline needs two qualifiers:

- **Harness tier alone: 57.1%.** The static gates and the script self-tests caught 20 of the 35
  seeds. The other 11 were caught only by an app's own `tsc` or Vitest suite. The scan that
  printed "0 findings" (`harness-status.mjs --gate`) caught 11 seeds: the 10 guardrail seeds and
  PR #41's tautological tripwire. It caught none of the 13 September bugs. Most of the safety
  comes from the per-app tests written with each fix, not from the scan.
- **Excluding guardrail seeds: 84%.** The guardrails were designed around these exact lines,
  so they are expected to catch them. The 25 other seeds give the fairer number.

Catches per gate (a seed can be caught by more than one): Vitest 12, `harness-status --gate` 11,
script self-tests 5, `tsc` 3, loop-stats 2, guardrail-integrity 2, and 1 each for learn,
doc-claims, peer-consistency, lockfile-pins, enum-blast-radius and secrets.

## What it missed

| Seed | Why nothing caught it |
| --- | --- |
| `sept-elder-unreadable-plan-overwritten` | The guard lives in `app/page.tsx`. Only `e2e/storage-recovery.spec.ts` exercises it, and Playwright is not measured here. |
| `lesson-pagehide-flush-removed` | Same shape: the `pagehide` flush lives in `app/page.tsx`, so only a browser test could see it. |
| `sept-recipe-seed-array-shared` | **A real gap.** The September fix copies the seed data before returning it, but no unit test fails when `parseStored` returns the shared seed array. |
| `sept-audit-failure-exit-zero` | **A real gap.** `security-smoke.test.mjs` covers the report text and JSON, but not `main()`'s exit code. A smoke run where every audit failed would exit 0. |

The last two are follow-up work: each needs a test that fails on its seed. They are left
unfixed here so this change records the gates as they are now.

## What is and isn't measured

Measured: `harness-status --gate`, `harness-learn`, `check-doc-claims --gate`,
`check-loop-stats`, `check-peer-consistency`, `check-lockfile-pins`, the diff-shaped `check-enum-blast-radius`,
`check-guardrail-integrity` and `check-secrets` (against the seed commit, empty PR body), the
self-test of any `scripts/*.mjs` a seed touches, and `npx tsc --noEmit` plus `npx vitest run` in
each app a seed touches.

Not measured: lint, the production build, and Playwright + axe. A seed only those would catch
counts as missed, so 88.6% is a floor for the full `test-app.mjs` gate. Informational sensors
never count as catches, because they do not block a merge. A gate that is red on the
unmodified tree is excluded from scoring (none were in this run).

One catch is incidental. `sept-mood-throwing-storage-getter` failed `tsc` only because the
reverted code left `sessionStorage` unused. The Vitest catch on the same seed is the real one.

## Keeping it honest

- Each seed's anchor text must occur exactly once. If code moves, the seed is reported as
  `stale`, kept out of the rate, and counted. Re-anchor it instead of deleting it.
  `--check` lists stale seeds without running any gates.
- `seeded-bug-benchmark.test.mjs` runs in CI (`sdd-sentinel.yml`). It tests the scoring core and
  fails if the committed results lack a catalog seed or their summary does not recompute from
  the per-seed rows. A hand-edited rate fails there. The doc-claim above ties this page's number
  to the results file.
- The full run needs installed app dependencies and takes about three minutes, so it is a manual,
  informational command, like `run-mutation.mjs`. Re-run it after adding a seed or changing a
  gate, then commit the updated JSON.

```
node scripts/seeded-bug-benchmark.mjs                # full run, rewrites the results file
node scripts/seeded-bug-benchmark.mjs --only <ids>   # subset, prints only
node scripts/seeded-bug-benchmark.mjs --check        # do all seeds still apply?
node scripts/seeded-bug-benchmark.mjs --rate         # committed overall rate
node scripts/check-doc-claims.mjs --gate docs/seeded-bug-benchmark.md
```

To add a seed, take a bug that has shipped or has a lesson, write the smallest edit that brings
it back, and say where it came from. Seeds may not contain a literal credential, because
`check-secrets` scans the catalog too.
