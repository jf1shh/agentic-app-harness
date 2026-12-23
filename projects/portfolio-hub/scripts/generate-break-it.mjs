#!/usr/bin/env node
// Regenerates the "Try to break it" page's data from the seeded-bug benchmark
// and the harness's line rules. Run after either changes:
//   npm run generate:break-it

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBreakItData, renderBreakItJson, renderLineRules } from './breakItCompute.mjs';

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = computeBreakItData(join(APP_ROOT, '..', '..'));

writeFileSync(join(APP_ROOT, 'src/data/breakIt.generated.json'), renderBreakItJson(data));
writeFileSync(join(APP_ROOT, 'src/data/lineRules.generated.mjs'), renderLineRules());
console.log(`Wrote ${data.bugs.length} bugs (benchmark at ${data.commit}) and the line rules.`);
