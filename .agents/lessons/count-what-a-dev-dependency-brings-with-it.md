# Count What a Dev Dependency Brings With It Before Triaging Its Advisories One by One

In December 2026 the repo had 40 open npm advisories, 5 of them critical. Triage by advisory
would have meant five separate arguments about Windows batch-file injection, git config
includes and Azure auth flows. Triage by *parent* took one line: every critical, and most of
the highs, arrived through `promptfoo`, a devDependency of one app, used for one thing: running
20 golden queries through LexiVault's own search function and averaging a reciprocal rank. No
model, no network, no prompt. It accounted for 629 of the lockfile's 1,727 packages. Its next
release also dropped Node 20, so "just bump it" would have forced a runtime change on every
workflow.

`scripts/rag-eval-gate.mjs` now runs the same queries under Vitest, which the app already had,
and scores them itself. Same golden set, same formula, same floors, same result before and
after (20/20, MRR 1.000). The lockfile fell to 1,143 packages and the advisory count to 13 with
no criticals.

- **Ask what each advisory's root parent is before asking whether the advisory applies.**
  `npm audit --json` gives `effects` and `fixAvailable.name`; group by that.
- **Compare a tool's footprint with the part of it you use.** A general evaluation framework is
  the wrong size for a deterministic ranking check. A count of packages reachable only through
  one dependency is cheap to compute from the lockfile and makes the trade visible.
- **Prove the replacement measures the same thing.** Capture the old tool's output first, then
  require the new one to reproduce it, then break the engine and watch the new gate fail (a
  reversed sort drops this one to 9/20, MRR 0.307).
- **`npm audit --omit=dev` separates what ships from what builds.** Only 2 of the 21 high or
  critical entries were in shipped code, both one zod advisory. LexiVault moved to zod 4. The
  other copy is nested under `@imgly/background-removal`, which validates only its own config
  object with unconstrained primitives, so the advisory (memory exhaustion on constrained
  collections) has nothing to act on there; no fixed 3.x exists.

Not mechanically detectable: whether a dependency is worth its footprint is a judgement.
