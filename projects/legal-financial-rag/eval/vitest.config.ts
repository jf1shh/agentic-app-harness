import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts on purpose: the unit suite runs under jsdom with
// the app's setup file, and must never pick this file up. This config exists
// only so scripts/rag-eval-gate.mjs can execute the TypeScript search engine.
export default defineConfig({
  test: {
    include: ['eval/**/*.eval.ts'],
    environment: 'node',
  },
});
