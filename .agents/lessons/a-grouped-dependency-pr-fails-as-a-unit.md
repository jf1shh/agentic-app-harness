# A Grouped Dependency PR Fails as a Unit, and a Per-App Updater Cannot See the Root Lockfile

From October 14 to December 4, 2026 the weekly grouped Dependabot PR was opened eight times
(#384, #388, #394, #396, #401, #407, #411, #420) and merged zero times. Two separate causes,
neither visible from the PR list, which only showed "checks failed, closed, reopened".

- **One unsatisfiable bump blocks every other bump in its group.** The group carried about 22
  updates. One of them, `eslint-plugin-react-refresh` 0.4.26 → 0.5.8, peers on `eslint ^9 || ^10`
  while the three Vite apps pin eslint 8, so `npm install` died with `ERESOLVE` before any suite
  started. Dependabot's "ignore majors" rule did not catch it because a 0.x minor is a breaking
  change that semver labels as minor. When a grouped PR is red, read the first `npm error` in one
  failing job, find the single package behind it, and exclude that one in `.github/dependabot.yml`
  with the reason and the condition for removing the exclusion.
- **A per-directory updater in an npm workspace changes `package.json` and nothing else.** The
  shared `package-lock.json` sits above each `projects/<app>` directory, so every PR from the
  per-app `directories` config touched zero lockfile lines (#383 and #387 merged that way).
  CI's `npm install` re-resolved on the fly, so the suites ran against versions the committed
  lockfile did not record. Root-run PRs (#409, #418) carry both files. The config now uses the
  single root `directory: "/"`, and `check-lockfile-pins.mjs` fails any PR whose pins and
  lockfile disagree.
- **Auto-merge has to wait on every gate, not the slowest one.** `dependabot-automerge.yml`
  keyed on the Harness Testing Suite alone, so a PR the Sentinel had failed could still merge.
  It now requires both workflows to have succeeded on the same commit.

Not a guardrail: the first is a judgement about one package, and the second and third are
properties of CI configuration that `check-lockfile-pins.mjs` and the workflow itself now enforce.
