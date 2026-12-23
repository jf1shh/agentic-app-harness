import { BreakItBug, BreakItData, BreakItDataSchema } from '../schemas';
import { BUG_COPY } from './breakItCopy';
import raw from './breakIt.generated.json';
import { LINE_RULES } from './lineRules.generated.mjs';

const parsed = BreakItDataSchema.parse(raw);
const copyOrder = Object.keys(BUG_COPY);

/** Benchmark data in the order the wording file lists the bugs, most relatable first. */
export const BREAK_IT: BreakItData = {
  ...parsed,
  bugs: [...parsed.bugs].sort((a, b) => copyOrder.indexOf(a.id) - copyOrder.indexOf(b.id)),
};

export interface LineRule {
  id: string;
  label: string;
  why: string;
  exts: string[];
  test: (line: string) => boolean;
}

/** The harness's own line rules that `text` breaks, checked line by line as the scan does. */
export function rulesBrokenBy(text: string): LineRule[] {
  const lines = text.split(/\r?\n/);
  return (LINE_RULES as LineRule[]).filter((rule) => lines.some((line) => rule.test(line)));
}

/** The bug named by a `#<bug-id>` address, or the first bug when it names none. */
export function bugFromHash(hash: string): BreakItBug {
  return BREAK_IT.bugs.find((b) => `#${b.id}` === hash) ?? BREAK_IT.bugs[0];
}
