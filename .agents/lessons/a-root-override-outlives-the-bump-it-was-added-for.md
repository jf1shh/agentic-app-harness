# A Root `overrides` Entry Outlives the Bump It Was Added For, and Then Silently Defeats the Next One

On October 13 the root `package.json` gained `overrides.next: "16.3.8"` and
`overrides.vitest: "4.1.11"` to force two security bumps through every workspace. Later
Dependabot PRs moved the three Next.js apps to an exact `"next": "16.4.5"` and all six apps to
`"vitest": "4.1.12"`. An override beats a workspace's own pin, so `package-lock.json` kept
resolving 16.3.8 and 4.1.11. Each of those PRs merged green: the six app suites passed, the
harness gate passed, Pages deployed. The build that shipped was the version the bump existed to
leave, and it sat inside the advisory range the bump was closing. `npm ls` reported both as
`invalid`; nothing in the loop ran `npm ls`, and `npm install` does not treat it as an error.

Found on December 4 by reading `npm ls --package-lock-only`, not by any gate.

- **An override is a standing instruction, not a one-time fix.** When it is added to force a
  version, the pin it enforces should move into the apps' own `package.json` files as soon as
  they can carry it, and the override should be deleted in the same change. Leave an override in
  place only for a transitive dependency no app declares (the `xcode`/`uuid` entry is that case).
- **A green dependency bump proves the suite passes on whatever installed, not on what the diff
  names.** `scripts/check-lockfile-pins.mjs` now makes the claim checkable: every exact version
  an app pins must be the version the shared lockfile resolves for it. It runs in
  `sdd-sentinel.yml` and the pre-push hook, and is self-tested against the incident's shape.
- **Removing the override was not enough on its own.** `npm install` kept the stale per-app
  `vitest@4.1.11` entries in the lockfile until those entries were deleted and re-resolved. After
  changing an override, check `npm ls <package> --package-lock-only` rather than trusting the
  install to have converged.

Not a `GUARDRAILS` entry: it compares two files rather than matching one line, the same reason
`check-peer-consistency.mjs` is a standalone gate. This is the dependency-shaped case of
[Failure must not look like success](failure-must-not-look-like-success.md).
