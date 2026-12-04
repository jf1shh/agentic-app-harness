# Harness commands

The full command reference for the harness in `scripts/`, moved out of `CLAUDE.md` so it is not
loaded into every agent session (`node scripts/token-budget.mjs` measures that always-loaded
context). `CLAUDE.md` keeps the per-app commands, the authoritative gate, and the five harness
commands most work needs; everything else is here.

## Shortcuts (root `package.json`)

The repetitive steps, one `npm run` each from the repo root. Each runs the script named beside it,
so the rest of this page still describes what it checks.

```
npm run setup:lite     # npm ci --ignore-scripts: enough for lint, tsc, Vitest and every harness script,
                       # and skips postinstall downloads (onnxruntime-node) that can fail in a container
npm run selftest       # node scripts/run-self-tests.mjs: every scripts/*.test.mjs, in parallel (~3 s)
npm run gates          # the tracked .githooks/pre-push gates, whether or not the hook is installed
npm run pr-check       # node scripts/pr-check.mjs --fetch: CI's eight diff-shaped PR checks, locally
npm run check          # selftest + gates + pr-check: what the SDD Sentinel would say, before pushing
npm run test:app -- <AppName>   # node scripts/test-app.mjs <AppName>, the authoritative per-app gate
npm run test:changed   # node scripts/test-app.mjs --changed: only the apps this branch touches
npm run doctor         # node scripts/harness-doctor.mjs --fix-hints (includes npm audit, ~1 min)
```

`pr-check` reads a draft PR body with `node scripts/pr-check.mjs --body-file pr-body.md` (or
`PR_BODY` in the environment), because containment, diff size, blast radius and guardrail
integrity accept acknowledgements there. Its self-test reads `.github/workflows/sdd-sentinel.yml`
and fails if the Sentinel's diff-shaped checks and the local list differ. On Windows,
`.\scripts\harness.ps1 selftest` and `.\scripts\harness.ps1 pr-check [body-file]` do the same.

The harness's own Sense → Propose → Verify → Learn loop (see `.agents/AGENTS.md` §8):

```
node scripts/harness-status.mjs           # sense: scan every app, write harness-status.json
node scripts/harness-status.mjs --gate    # verify: blocking gate (guardrails + missing specs)
node scripts/harness-status.mjs --strict  # also report drift / manual-review findings
node scripts/emit-tasks.mjs               # propose: turn findings into tasks/<id>.md work orders
node scripts/emit-tasks.mjs --prune       # retire work orders whose findings are resolved
node scripts/harness-learn.mjs            # learn: enforce Lesson ⇄ Guardrail ⇄ Self-test traceability
node scripts/harness-status.test.mjs      # self-test the guardrails themselves
node scripts/run-self-tests.mjs           # every scripts/*.test.mjs in parallel (what CI runs);
                                           # --only <substr>, --serial, --timeout <s>
node scripts/pr-check.mjs                 # CI's diff-shaped PR checks locally; --body-file, --fetch, --base
node scripts/harness-history.mjs --record # learn: snapshot this commit's per-rule finding counts
node scripts/harness-history.mjs          # learn: report promotion candidates / never-fired guardrails
node scripts/harness-history.mjs --file=<ledger>  # report on (or --record into) another ledger file
node scripts/harness-history.test.mjs     # self-test the history analysis (streaks, candidates)
node scripts/check-enum-blast-radius.mjs  # diff-shaped: widened enum/union has an unvisited consumer
node scripts/check-doc-claims.mjs --gate  # verify: checked-in docs (this file included) match what they claim
node scripts/check-guardrail-integrity.mjs --base origin/master --head HEAD
                                           # diff-shaped: "who guards the guards" — blocks a deleted
                                           # guardrail or shrunk gate self-test, silent on additions
node scripts/check-loop-stats.mjs         # verify: committed portfolio-hub loop stats match the rulebook
node scripts/check-peer-consistency.mjs   # verify: no split react/react-dom, @types/*, or
                                           # @typescript-eslint plugin/parser majors, within an app
                                           # or across apps sharing an eslint major (not diff-shaped)
node scripts/check-peer-consistency.test.mjs  # self-test the peer/anchor-group matching
node scripts/check-lockfile-pins.mjs      # verify: every version an app pins is the version the root
                                           # lockfile resolves (catches a stale root `overrides` entry)
node scripts/check-lockfile-pins.test.mjs # self-test the pin/lockfile matching
node scripts/token-budget.mjs             # informational: measured size of CLAUDE.md + its @imports
node scripts/token-budget.test.mjs        # self-test the measurement and thresholds
node scripts/test-app.test.mjs            # self-test test-app's --changed mapping and flake counting
node scripts/install-git-hooks.mjs        # installs the local pre-push gate (root "prepare" script)
node scripts/install-git-hooks.test.mjs   # self-test the installer + the tracked .githooks/pre-push
node scripts/run-mutation.mjs <AppName>   # informational: Stryker mutation score for one app
node scripts/run-mutation.mjs --all       # informational: Stryker mutation score for every app
node scripts/run-mutation.test.mjs        # self-test the mutation-scoring logic
node scripts/harness-status-rdjson.mjs    # bridges guardrail hits to reviewdog rdjsonl (inline PR comments)
node scripts/harness-status-rdjson.test.mjs  # self-test the rdjsonl bridge
node scripts/check-secrets.mjs --base origin/master --head HEAD
                                           # diff-shaped: blocks a committed credential on an added line
node scripts/check-secrets.mjs --tree     # one-time full-tree audit (not diff-shaped)
node scripts/check-secrets.test.mjs       # self-test the secret-pattern matching
node scripts/check-containment.mjs --base origin/master --head HEAD
                                           # diff-shaped: blocks unacknowledged harness infra touches
node scripts/check-containment.test.mjs   # self-test the containment matching
node scripts/check-diff-size.mjs --base origin/master --head HEAD
                                           # diff-shaped: warns at 400, blocks at 800 changed lines
node scripts/check-diff-size.test.mjs     # self-test the diff-size computation
node scripts/check-instruction-tamper.mjs --base origin/master --head HEAD
                                           # diff-shaped sensor: detects rule weakening / gate bypass
                                           # in instruction files and workflows (non-blocking)
node scripts/check-instruction-tamper.test.mjs  # self-test the tamper detection heuristics
node scripts/check-spec-ordering.mjs --base origin/master --head HEAD
                                           # diff-shaped sensor: flags logic changes without a
                                           # matching spec or test touch (non-blocking)
node scripts/check-spec-ordering.test.mjs  # self-test the ordering detection
node scripts/check-readme-freshness.mjs --base origin/master --head HEAD
                                           # diff-shaped sensor: flags source changes without a
                                           # README update (non-blocking)
node scripts/check-readme-freshness.test.mjs  # self-test the README freshness detection
node scripts/check-dependency-audit.mjs   # informational sensor: npm audit --json against the
                                           # shared root lockfile, one summary instead of six
node scripts/check-dependency-audit.mjs --json  # machine-readable summary
node scripts/check-dependency-audit.test.mjs  # self-test the audit-summarizing logic (fixture-driven)
node scripts/generate-context-digest.mjs   # advisory: write .context-digest.json (per-app hashes,
                                           # module counts, guardrail/lesson counts, HEAD commit)
node scripts/generate-context-digest.mjs --diff  # compare saved digest against live state — shows
                                           # which apps' specs/schemas changed since session start
node scripts/generate-context-digest.test.mjs  # self-test the digest generation and diffing
node scripts/emit-github-issues.mjs       # propose (alternate output): findings -> tasks/issues.json
node scripts/emit-github-issues.mjs --upload  # also print the gh CLI bulk-upload loop
node scripts/emit-github-issues.test.mjs  # self-test the issue-shaping logic
node scripts/seeded-bug-benchmark.mjs     # informational: re-inject each known bug, record which gate
                                           # catches it -> docs/seeded-bug-benchmark.json (catch rate)
node scripts/seeded-bug-benchmark.mjs --check  # every seed still applies to the tree?
node scripts/seeded-bug-benchmark.test.mjs  # self-test the scoring + committed results (runs in CI)
```

Mutation testing (`run-mutation.mjs`), the dependency-vulnerability audit
(`check-dependency-audit.mjs`), and the reviewdog inline-annotation bridge
(`harness-status-rdjson.mjs`) are all informational/additive — see `.agents/AGENTS.md` §8's
"Mutation testing", "Dependency vulnerability audit", and "Inline PR annotations" subsections for
why each stays outside `harness-status.mjs`'s fast sense loop and never blocks a merge on its own.
`check-secrets.mjs` is diff-shaped like `check-enum-blast-radius.mjs` but **is** blocking, with no
PR-body escape hatch — see `.agents/AGENTS.md` §11. `check-containment.mjs` blocks unacknowledged
touches to harness infrastructure (scripts, AGENTS.md, CLAUDE.md, CI workflows, git hooks, spec
templates) — name the file in the PR body or use `[containment-override: path]` to pass.
`check-diff-size.mjs` warns at 400 and blocks at 800 net changed lines (excluding generated/lock
files) — add `[large-diff-acknowledged]` to the PR body to override.
`check-instruction-tamper.mjs` is a non-blocking sensor that detects rule weakening (removed
MUST/NEVER/always/mandatory/blocking/required) in instruction files, gate bypass
(`--no-verify`, `continue-on-error: true`, `if: false`) in workflows, and scope expansion
(`exclude:` additions) — informational only, exits 0 always.
`check-spec-ordering.mjs` is a non-blocking sensor that flags apps where logic modules changed
without a matching spec or test file touch — add `[spec-unchanged: reason]` to the PR body to
silence. `check-readme-freshness.mjs` is a non-blocking sensor that flags PRs where app
source or harness infrastructure changed without a corresponding README update — add
`[readme-unchanged: reason]` to the PR body to silence.
`generate-context-digest.mjs` is an advisory-only tool (no CI step, no gate):
it writes a `.context-digest.json` snapshot of per-app spec/schema hashes, module counts, and
guardrail/lesson counts so agents can detect context staleness during long-running sessions —
run it at session start and again with `--diff` before pushing to see what changed.
`emit-github-issues.mjs` is
optional tooling, not part of any gate — see `tasks/README.md`'s "Optional: bulk-import as GitHub
Issues" section.

`.\scripts\harness.ps1 {status|tasks|verify|learn|history}` wraps the same five in one entry point.
`harness-history.json` (git-tracked, unlike the gitignored `harness-status.json` snapshot) is the
seed of the per-commit ledger `harness-history.mjs` reads and appends to. The live ledger is the same
file on the `harness-history` branch, which `.github/workflows/harness-history.yml` appends to on
every push to master; read it with `--file=` (see the script's header) — see `.agents/AGENTS.md` §8.
`.\scripts\validate-specs.ps1 -Strict` (PowerShell only, no Node port) checks every app has a spec,
README, Zod usage, and BDD-formatted specs — non-strict mode only fails on a missing spec.
`.\scripts\scaffold-app.ps1` scaffolds a new `projects/<app>` with the expected skeleton.
`.\scripts\build-mobile.ps1` builds the Capacitor Android shell for `mood-diner`.
