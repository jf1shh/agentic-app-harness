# LexiVault Retrieval-Precision Eval

A deterministic, **LLM-free** evaluation of LexiVault's hybrid search engine, wired
into the harness as a **blocking gate**. It proves the retrieval *ranks the right
document first* — a property unit tests don't cover — and fails CI if ranking
quality regresses, the same way a guardrail regression does.

## Why no LLM

The harness contract is "no embedded model, no API key, reproducible in CI."
Retrieval precision is a *deterministic* property of the engine (`searchHybrid` +
BM25 + cosine), so the eval exercises the real engine over a labeled corpus and
scores the ranking directly — no model, no network, stable in CI.

## How it works

| File | Role |
|---|---|
| `goldenset.json` | Single source of truth: 20 counsel queries → the document (+ section) that must be retrieved, including paraphrase / morphological-variant queries with low keyword overlap that stress the vector channel. Derived from `src/lib/datasets/authenticSampleDocs.ts`. |
| `retrieval.eval.ts` | Indexes the sample corpus with the app's real `chunkDocument`, runs the production `searchHybrid` once per golden query, and writes the ranked hits to a file. Makes no quality judgement itself. |
| `vitest.config.ts` | Runs that one file under Vitest in a Node environment, separate from the app's jsdom unit suite. Vitest is only the TypeScript runner here. |
| `scripts/rag-eval-gate.mjs` (repo root) | Scores each case by **reciprocal rank** of the expected doc (`hit = in topK`, `score = 1/rank`; mean score = **MRR**) and enforces the floors. Its scoring is self-tested by `scripts/rag-eval-gate.test.mjs`. |

This ran on promptfoo until December 2026. The eval is deterministic and calls no model, and
promptfoo was holding 629 of the lockfile's 1,727 packages and every critical advisory in the
repo, so it was replaced with the files above. The golden set, the engine call, the scoring
formula and both floors are unchanged, and the result was identical before and after
(20/20, MRR 1.000).

## Metrics & thresholds

The gate (`scripts/rag-eval-gate.mjs`) runs the eval and enforces two floors:

- **hit-rate@K** — share of golden queries whose expected document lands in the top-K (K=3). Floor: **90%**.
- **MRR** — mean reciprocal rank of the expected document. Floor: **0.75**.

Current baseline (128-dim feature-hashed embedding): **hit-rate@K 100%, MRR 1.000**
(every expected doc ranks #1), so the floors leave headroom to catch a real
regression without flaking. For reference, the previous 32-dim char-code embedding
scored MRR 0.975 on the same set — the corpus is only four documents, so hit-rate@K
saturates and MRR is the more discriminating signal here; the embedding's benefit
grows with corpus size.

## Running it

```bash
# From the repo root — the harness gate (blocking, used in CI):
node scripts/rag-eval-gate.mjs
#   or:  ./scripts/harness.ps1 rag-eval

# From this app — the same gate:
npm run eval
```

## Extending the eval

Add a query + its expected `documentId`/`section` to `goldenset.json`. Keep labels
in sync when the corpus in `authenticSampleDocs.ts` changes. To tighten the gate as
the engine improves, raise `MIN_HIT_RATE_AT_K` / `MIN_MRR` in
`scripts/rag-eval-gate.mjs`.

This is a small deterministic ranking regression suite: hit-rate@K measures whether the
expected document appears, not the fraction of all returned passages that are relevant.
It does not evaluate generated answers, legal correctness, adversarial robustness, or
retrieval quality on a representative large corpus.
