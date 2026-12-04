#!/usr/bin/env node
// Self-test for the RAG retrieval gate's scoring (see rag-eval-gate.mjs). The
// gate blocks merges, so its arithmetic is itself gated: a missed document must
// score zero, a hit outside topK must count as a miss while still earning its
// reciprocal rank, and each floor must fail the gate on its own.
//
// The last case runs the real gate end to end, so the wiring to Vitest and the
// app's search engine cannot silently come apart from the scoring tested here.
//
// Zero dependencies; run with:
//   node scripts/rag-eval-gate.test.mjs

import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIN_HIT_RATE_AT_K, MIN_MRR, scoreCase, summarize, verdict } from './rag-eval-gate.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

let failures = 0;
const ok = (cond, label) => {
  if (cond) console.log(`✓ ${label}`);
  else {
    console.error(`✗ ${label}`);
    failures += 1;
  }
};

const hits = (...ids) => ids.map((documentId, i) => ({ documentId, sectionTitle: 's', score: 1 - i / 10 }));
const kase = (expectedDocId, ranked) => ({ query: `q for ${expectedDocId}`, expectedDocId, ranked });

/* ---- scoreCase ---------------------------------------------------------- */
{
  // Given the expected document ranked first, When scored, Then it is a hit with RR 1.
  const first = scoreCase(kase('a', hits('a', 'b', 'c')), 3);
  ok(first.inTopK === true && first.rank === 1 && first.reciprocalRank === 1, 'rank 1 is a hit with reciprocal rank 1');

  // Given it ranked third with topK 3, When scored, Then it is still a hit with RR 1/3.
  const third = scoreCase(kase('c', hits('a', 'b', 'c')), 3);
  ok(third.inTopK === true && third.rank === 3 && Math.abs(third.reciprocalRank - 1 / 3) < 1e-9, 'rank 3 at topK 3 is a hit with reciprocal rank 1/3');

  // Given it ranked fourth with topK 3, When scored, Then it is a miss that keeps RR 1/4.
  const fourth = scoreCase(kase('d', hits('a', 'b', 'c', 'd')), 3);
  ok(fourth.inTopK === false && fourth.rank === 4 && fourth.reciprocalRank === 0.25, 'rank 4 at topK 3 is a miss but keeps reciprocal rank 1/4');
  ok(/ranked 4, outside topK=3/.test(fourth.reason), 'an out-of-topK miss says where the document ranked');

  // Given it was not retrieved, When scored, Then it is a miss with RR 0.
  const absent = scoreCase(kase('z', hits('a', 'b')), 3);
  ok(absent.inTopK === false && absent.rank === 0 && absent.reciprocalRank === 0, 'an unretrieved document is a miss with reciprocal rank 0');
  ok(/not retrieved at all/.test(absent.reason), 'an unretrieved miss says so');

  // Given no hits at all, When scored, Then it is a miss and does not throw.
  const empty = scoreCase(kase('a', []), 3);
  ok(empty.inTopK === false && empty.reciprocalRank === 0 && /<no hits>/.test(empty.reason), 'an empty ranking is a miss');
}

/* ---- summarize ---------------------------------------------------------- */
{
  // Given ranks 1, 2, 4 and absent at topK 3, When summarized, Then 2 of 4 hit and MRR is the mean RR.
  const s = summarize({
    topK: 3,
    results: [kase('a', hits('a')), kase('b', hits('a', 'b')), kase('d', hits('a', 'b', 'c', 'd')), kase('z', hits('a'))],
  });
  ok(s.total === 4 && s.hits === 2, `counts 2 of 4 in topK (got ${s.hits}/${s.total})`);
  ok(s.hitRateAtK === 0.5, `hit-rate@K is 0.5 (got ${s.hitRateAtK})`);
  ok(Math.abs(s.mrr - (1 + 0.5 + 0.25 + 0) / 4) < 1e-9, `MRR is the mean reciprocal rank 0.4375 (got ${s.mrr})`);
  ok(s.failures.length === 2 && s.failures[0].query === 'q for d', 'lists each case outside topK with its query');

  // Given no cases, When summarized, Then both metrics are 0 rather than NaN.
  const none = summarize({ topK: 3, results: [] });
  ok(none.total === 0 && none.hitRateAtK === 0 && none.mrr === 0, 'an empty result set scores 0, not NaN');
}

/* ---- verdict ------------------------------------------------------------ */
{
  ok(verdict({ total: 20, hitRateAtK: 1, mrr: 1 }).pass === true, 'a perfect run passes');
  ok(verdict({ total: 20, hitRateAtK: MIN_HIT_RATE_AT_K, mrr: MIN_MRR }).pass === true, 'exactly at both floors passes');
  const lowHit = verdict({ total: 20, hitRateAtK: MIN_HIT_RATE_AT_K - 0.01, mrr: 1 });
  ok(lowHit.pass === false && lowHit.hitRateOk === false && lowHit.mrrOk === true, 'hit-rate just under its floor fails on its own');
  const lowMrr = verdict({ total: 20, hitRateAtK: 1, mrr: MIN_MRR - 0.01 });
  ok(lowMrr.pass === false && lowMrr.mrrOk === false && lowMrr.hitRateOk === true, 'MRR just under its floor fails on its own');
  // An eval that ran zero cases proved nothing, so it must not read as a pass
  // even if a caller hands over metrics that clear both floors.
  ok(verdict({ total: 0, hitRateAtK: 1, mrr: 1 }).pass === false, 'zero cases never passes, whatever the metrics say');
}

/* ---- the real gate, end to end ------------------------------------------ */
{
  const run = spawnSync(process.execPath, [join(__dirname, 'rag-eval-gate.mjs')], { encoding: 'utf8' });
  const out = `${run.stdout}${run.stderr}`;
  if (run.status === 2 && /is not installed/.test(out)) {
    console.log('- end-to-end run skipped: app dependencies are not installed here');
  } else {
    ok(run.status === 0, `the real gate exits 0 on the committed engine and golden set (exit ${run.status})`);
    ok(/Golden queries: 20 \| In-topK: 20\/20 \| hit-rate@K: 100\.0% \| MRR: 1\.000/.test(out), 'the real gate reports the documented baseline: 20/20, MRR 1.000');
  }
}

if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exit(1);
}
console.log('\nAll rag-eval-gate tests passed.');
