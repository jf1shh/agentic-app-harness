// LexiVault retrieval eval — the half that needs the app's TypeScript.
//
// This is NOT an LLM call. It indexes the sample corpus with the app's real
// chunker, runs the production `searchHybrid` engine once per golden query, and
// writes the ranked document hits to the file named by RAG_EVAL_OUT. It makes no
// quality judgement of its own: scripts/rag-eval-gate.mjs scores the ranks and
// owns the floors, so there is one place that decides pass or fail.
//
// Run through the gate, not directly:  node scripts/rag-eval-gate.mjs

import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SAMPLE_DOCUMENTS } from '../src/lib/datasets/authenticSampleDocs';
import { chunkDocument } from '../src/lib/rag/chunker';
import { searchHybrid } from '../src/lib/rag/vectorEngine';
import type { DocumentChunk, SecurityPrivilegeLevel } from '../src/lib/schemas';
import goldenset from './goldenset.json';

const ALL_LEVELS: SecurityPrivilegeLevel[] = [
  'CONFIDENTIAL',
  'ATTORNEY_CLIENT_PRIVILEGE',
  'WORK_PRODUCT',
  'PUBLIC_RESTRICTED',
];

// Build the chunk index once across the whole corpus.
const INDEX: DocumentChunk[] = SAMPLE_DOCUMENTS.flatMap((doc) =>
  chunkDocument(doc.content, {
    documentId: doc.id,
    documentTitle: doc.title,
    entityName: doc.entityName,
    documentType: doc.documentType,
    privilegeLevel: doc.privilegeLevel,
  }),
);

test('Given the golden queries, When each runs through the production hybrid search, Then its ranked hits are written for the gate to score', () => {
  const outFile = process.env.RAG_EVAL_OUT;
  expect(outFile, 'RAG_EVAL_OUT is not set: run this through node scripts/rag-eval-gate.mjs').toBeTruthy();

  const results = goldenset.cases.map((c) => ({
    query: c.query,
    expectedDocId: c.expectedDocId,
    ranked: searchHybrid({
      query: c.query,
      chunks: INDEX,
      allowedPrivilegeLevels: ALL_LEVELS,
      topK: 5,
    }).map((hit) => ({ documentId: hit.documentId, sectionTitle: hit.sectionTitle, score: hit.score })),
  }));

  expect(results.length).toBeGreaterThan(0);
  writeFileSync(outFile as string, JSON.stringify({ topK: goldenset.topK, results }));
});
