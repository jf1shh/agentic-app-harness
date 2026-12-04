# A Captured Command With No Time Limit Turns a Stall Into Silence

`scripts/test-app.mjs` ran `npx playwright install --with-deps chromium` with its output
captured and no time limit. On 2026-12-04 that one command sat for 17, 20 and 23 minutes on
three CI legs whose whole suites take one to four minutes. The job log showed the Vitest
summary, then nothing, then the first Playwright line. Every leg ended green, so no check
reported a problem; the cost showed up only as a pull request that waited half an hour.

Two things made it undiagnosable. The command did two unrelated jobs, a browser download and
an `apt-get` run, so even its duration could not say which half was slow. And its output was
piped and dropped on success, so the one run that could have named the mirror or package
involved left no trace. The 23-minute case had the browser cache restored, which is the only
reason the download could be ruled out afterwards.

What changed: the two halves are separate commands whose output goes to the log, and the
`apt-get` half carries a five-minute limit. When that limit is hit the runner checks whether
the pinned browser launches anyway and continues with it, saying so. The decision order lives
in `planBrowserSetup`, which takes its effects as arguments and is covered by
`scripts/test-app.test.mjs`.

It paid off on the first slow run afterwards. The log read `Fetched 35.1 MB in 3min 43s
(157 kB/s)` where other legs of the same commit read `in 0s (85.0 MB/s)`: the stall was the
package download from the mirror, which nothing in the old log could have shown. CI now keeps
those files between runs.

The general rule: a subprocess that reaches the network gets a time limit, and its output is
only hidden when the same code path prints it on failure **and** on slowness. Capturing
output to keep a log tidy is fine for a command that can only succeed or fail quickly. For
one that can stall, the tidy log is the defect.

Not a guardrail: whether a spawned command can stall depends on what it runs, which no
`test(line)` predicate over the call site can see.
