# Handoff — September 6 monorepo review and remediation

Worktree: `/home/jaredf/Projects/harness-hardening-review`
Branch: `fix/monorepo-hardening`, based on `ce0d198`.
Original checkout: `/home/jaredf/Projects/agentic-app-harness` remains untouched, including
its untracked `CLAUDE.md.bak-2026-09-05`. No push, merge, deployment, or messages to others.

Read [docs/monorepo-hardening.md](docs/monorepo-hardening.md) for the full assessment, findings,
fixes, exact validation, and limits. Main fixes: safe release metadata, honest audit failures,
real Smart Recipe browser persistence, stable IDs/write failures, Elder Care recovery/save/key
ordering, MoodDiner blocked-storage handling, serialized LexiVault audit/fingerprints/view
locking, static-server resilience, and accurate portfolio/security claims.

Verification: six full app gates pass; 1,362 Vitest tests and 254 Playwright tests. Harness
self-tests: 29 files pass. Doctor: all 8 checks pass; scanner: 1 informational LexiVault roadmap
finding, 0 blocking. Learn: 10 guardrails, 59 lessons. Retrieval: 20/20 hit-rate@K, MRR 1.000.
Node 20.20.2; compatible npm 10.9.9 in `/tmp/harness-node20`. Detailed local transcripts are
`/tmp/harness-*.txt`; these temporary files are not repository artifacts. New tests were red
before fixes; four deliberate mutations were caught and restored. Desktop screenshot refreshed;
390px overflow check passed with no JavaScript errors.

Next priorities: review the change before merging; decide whether to design an actual
persistent encrypted LexiVault; address travel input resource limits/geocoding validation;
revisit Elder Care plaintext fallback and multi-tab recovery/erasure behavior; validate
infrastructure, Android devices, manual accessibility, and external data provenance separately.

## Harness feedback and CI speed — 2026-12-04

Branch `claude/project-thread-xzmnyt`. Four gaps from the December review:

- History ledger: `.github/workflows/harness-history.yml` records `harness-history.mjs --record`
  on every master push into the `harness-history` branch (master is PR-only). `--file=` points
  the script at any ledger; the SDD Sentinel report reads the live one. The branch is created by
  the first master push after merge.
- Flakes: `test-app.mjs` runs Playwright with `--reporter=list,json` and prints a flaky count
  (tests that passed only on retry) per run, adds it to the job summary, and raises a CI warning
  annotation when it is above zero. Advisory only; retries are unchanged.
- Token budget: thresholds now measure `CLAUDE.md` plus its `@` imports (≈4 chars/token) instead
  of waiting for self-reported sessions, and the finding is sensed once per scan instead of once
  per app. The CLAUDE.md command list moved to `docs/harness-commands.md` (24.5 KB → 16.8 KB).
  The measurement is still ≈20.1k tokens (from ≈21.9k), over the 15k warning: `.agents/AGENTS.md` alone is
  ≈14.7k. Slimming it is the next step and is not done here.
- CI: Playwright browsers are cached per pinned Playwright version in `ci.yml`.

## Public portfolio alignment — 2026-10-12

Jared confirmed the October 10 LinkedIn wording as the source for this update. README and portfolio About/footer now say 17 years at Liberty Mutual, 11 as senior appraiser; building with AI coding agents since March 2026; moving into AI enablement and product. The portfolio links https://www.linkedin.com/in/jaredfisher-ai/. Its spec, README, and existing contact browser checks are aligned.

Verification on the isolated refresh checkout: full `node scripts/test-app.mjs portfolio-hub` with Node 20.20.2/npm 10.8.2 passed lint, type check, 65 unit tests and 13 browser tests including automated accessibility and the production Pages subpath. The dependency audit reported existing advisories (non-blocking in this gate); dependency versions were not changed. A mutation restoring the old App.tsx title/link failed both updated contact tests; restoring the final file passed 2/2. The six-app VERIFY scan reported 0 blocking findings and 1 existing informational LexiVault drift finding; LEARN and documentation-claim gates passed.

Next action: human review/approval and merge of the public portfolio alignment PR after its required checks pass; then verify Pages deployment and rendered public links. No new runtime, retrieval, release, or application feature was introduced. Earlier handoff evidence above is historical.

## Smart Recipe Play release prep — 2026-11-02

Branch `claude/play-release-smart-recipe-121990`. Smart Recipe is the first app to ship on Google
Play. Agent-side work is done; see `PLAY-STORE-DEPLOY.md` §0 (owner-only checklist, in order) and §6
(checks rerun, Google's 12-testers-for-14-days rule as checked today, and the low "web wrapper"
review-risk verdict). Fixed here: Smart Recipe's WebView backup exclusion (`root`, not `file`), the
reusable Android workflow's per-app secret suffix (`secret_suffix`, passed only by Smart Recipe's
trigger so far), the store-listing and privacy-policy claims, and the screenshots (recaptured at
phone size by `store-listing/capture-screenshots.mjs`).

Open, not done here: the same backup-domain fix for MoodDiner, SmartPack and LexiVault; the
`secret_suffix:` line for SmartPack, LexiVault and Elder Care Planner; the in-app polish listed in
`PLAY-STORE-DEPLOY.md` §6.3. Keystore, secrets, Play Console and testers are owner-only.

## Stale root overrides and doctor timeout — 2026-12-04

Branch `claude/project-thread-v2mawd`. A read-only review found two places where the harness
reported better than the truth; both are fixed here.

- Root `overrides.next: "16.3.8"` and `overrides.vitest: "4.1.11"` were silently defeating the
  apps' own pins (`next` 16.4.5 in three apps, `vitest` 4.1.12 in all six), so the Dependabot
  bumps had merged green without changing what installed. Both overrides are removed and the
  lockfile now resolves the pinned versions. New blocking gate `scripts/check-lockfile-pins.mjs`
  (CI and pre-push) fails when an app's exact pin is not what the lockfile resolves. Lesson:
  `.agents/lessons/a-root-override-outlives-the-bump-it-was-added-for.md` (60 lessons now).
- `harness-doctor.mjs` killed the security smoke at its 10s default (the audit takes about 13s)
  and reported "audit skipped (no package.json)". A timed-out check is now reported as a timeout,
  the smoke has its own 60s limit, and the doctor's self-test drives `main()` against stub checks
  (about 2s instead of 22s, with exact assertions).

Open, not done here: the doctor now truthfully fails on the security smoke (45 high/critical
advisory hits across the six per-app audits, mostly transitive dev tooling); `npm ls --all
--package-lock-only` still lists four transitive `invalid` entries (`onnxruntime-web`, `uuid`,
`eslint-visitor-keys`, `gcp-metadata`) that the new gate deliberately does not judge;
`harness-history.json` has had no `--record` since August 23; six Dependabot PRs are open.

## Dependency backlog and advisory triage — 2026-12-04

Branch `claude/project-thread-v2mawd` (second PR from it; #422 is merged). Lessons:
`a-grouped-dependency-pr-fails-as-a-unit.md` and `count-what-a-dev-dependency-brings-with-it.md`
(62 lessons now).

- **promptfoo is gone** (owner decision, this date). `scripts/rag-eval-gate.mjs` runs
  `projects/legal-financial-rag/eval/retrieval.eval.ts` under Vitest and scores the ranks
  itself; scoring is self-tested in `scripts/rag-eval-gate.test.mjs`. Same golden set, formula
  and floors; 20/20 and MRR 1.000 before and after. Lockfile: 1,737 → 1,143 entries.
- **Advisories: 40 → 13, critical 5 → 0.** In-range transitive patches via `npm update <name>
  --package-lock-only`; LexiVault moved from zod 3.25.76 to 4.6.7. Remaining high: `tar` 7.x
  under `@capacitor/cli` (no Capacitor release takes tar 8, including 9.0.0, so Dependabot's tar
  update will keep reporting `security_update_not_possible`) and zod 3 nested under
  `@imgly/background-removal` (latest is 1.7.0; it validates only its own config, see the lesson).
- **Dependabot**: one root `directory: "/"` instead of six per-app directories, so PRs carry the
  lockfile; `eslint-plugin-react-refresh >=0.5.0` ignored until the Vite apps reach eslint 9;
  auto-merge now needs the Sentinel as well as the app suites. **Not yet observed**: the first
  Monday run under the new config. Check that the grouped PR touches `package-lock.json`.

How-to worth keeping: `npm audit fix` and bulk `npm update` fail on this tree (`ERESOLVE` from
the `@imgly/background-removal` ↔ `onnxruntime-web` peer pin); update one package per command.
A half-installed `node_modules` makes `npm update --package-lock-only` crash with
`Cannot read properties of null (reading 'edgesOut')`; delete it first. Deleting an entry from
the lockfile by hand and re-running `npm install --package-lock-only` does **not** re-resolve a
transitive dependency; it silently drops it.

Open: the ten moderate advisories (typescript-eslint 7 on the eslint-8 apps, Stryker's
minimatch); moving the Vite apps to eslint 9; Node 20 is past end of life and CI still pins it.

## CI browser setup stall — 2026-12-04

`scripts/test-app.mjs` ran `npx playwright install --with-deps chromium` captured and with no
time limit; it sat silent for 17, 20 and 23 minutes on three CI legs (once with the browser
cache restored). It is now `playwright install chromium` then `playwright install-deps
chromium`, both printed, the second limited to five minutes. On a timeout the runner probes
whether the pinned browser launches and continues with it, with a warning. Decision order:
`planBrowserSetup`, self-tested in `scripts/test-app.test.mjs`. Lesson:
`a-captured-command-with-no-time-limit-turns-a-stall-into-silence.md` (63 lessons now).

**Cause, seen on the first slow run after that change**: the download, not the install. Every
leg fetches the same 35.1 MB of `.deb` files (nine font packages the `ubuntu-26.04` image lacks,
ten library upgrades) from the Ubuntu mirror, at anything from 85 MB/s to 157 kB/s
(`Fetched 35.1 MB in 3min 43s` on one master leg, `1min 38s` on another, 0 to 7 s on the
rest). The 17 to 23 minute stalls left no output, so they are presumed, not shown, to be the
same download at a lower rate.
`ci.yml` now keeps those files in an `actions/cache` entry (`~/.cache/playwright-apt`, keyed on
the Playwright version and the runner image version) and copies them into
`/var/cache/apt/archives/` before the suite, so `apt-get` finds them and downloads nothing. It
still checks each file against the signed package index. The five-minute limit stays as the
backstop for a cache miss on a slow mirror; if a run continues after a timeout, fonts installed
by `install-deps` may be absent for that run.

## Seeded-bug benchmark — 2026-12-04

Branch `claude/project-thread-ep6qo1`. New informational tool `scripts/seeded-bug-benchmark.mjs`
re-introduces 35 known bugs (one per guardrail, PR #41, each September 6 fix reverted, other
LEARN lessons) one at a time in a throwaway worktree and records which gate catches each. Result
at `3278f7c` (and `cd48c22`): 31/35 caught (88.6%); harness tier alone 57.1%; the `harness-status` scan alone
caught none of the 13 September bugs. Details and misses: `docs/seeded-bug-benchmark.md`. CI runs
only the self-test, which rejects a hand-edited rate or a catalog seed with no recorded result.

Follow-up (same branch, after #424 merged): tests now cover the two real gaps the run found
(Smart Recipe handing out the shared seed array; `security-smoke` exiting 0 when every audit
failed, now via `exitCodeFor()`). Rate is 33/35 (94.3%). The two remaining misses are E2E-only
(`app/page.tsx` in elder-care-planner); Playwright is not measured by the benchmark.

## Dev-loop shortcuts — 2026-12-04

Branch `claude/project-thread-20w2yo`. `scripts/run-self-tests.mjs` finds and runs every
`scripts/*.test.mjs` in parallel with a per-file time limit; the SDD Sentinel now calls it in one
step instead of listing self-tests one step each. That list had missed 9 of 31 files
(harness-learn, emit-tasks, token-budget, harness-doctor, run-mutation, harness-status-rdjson,
generate-context-digest, emit-github-issues, fix-repowise-mcp-paths), which now run on every PR.
`scripts/pr-check.mjs` runs the Sentinel's eight diff-shaped checks locally against a draft body;
its self-test fails if that list drifts from the workflow. Root `npm run` shortcuts are listed in
`docs/harness-commands.md`.

## "Try to break it" page (2026-12-23)

Branch `claude/project-thread-ws504g`. New page at `projects/portfolio-hub/break-it/` (spec §5): visitors plant
a seeded bug and replay the recorded benchmark result, and can run the line rules live on their own text.
Data is generated by `npm run generate:break-it` from the seed catalog, `docs/seeded-bug-benchmark.json` and
`GUARDRAILS`; `breakIt.test.ts` fails on drift. Wording is in `src/data/breakItCopy.ts`, and a new seed
needs an entry there. Results shown are the run at `93064ac`; the benchmark was not re-run for this page.
The second commit is a proposed redesign (spec §5.4), modelled on jaredfisher.dev and urpackage.net. Jared has
not approved it. PR #439 is on hold and must not be merged until he does; his earlier merge approval was withdrawn.
