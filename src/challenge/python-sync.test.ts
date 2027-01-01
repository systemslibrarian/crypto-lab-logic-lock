/**
 * The Python programs the page shows are the source; python/starters and
 * python/solutions are copies for the kit. This test fails when they drift.
 * Regenerate with WRITE_PYTHON=1 npx vitest run src/challenge/python-sync.test.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PYTHON_CONTROL, PYTHON_STARTER, PYTHON_WORKED } from '../student-challenge';

const FILES: [string, string][] = [
  ['python/solutions/worked.py', PYTHON_WORKED],
  ['python/solutions/control.py', PYTHON_CONTROL],
  ['python/starters/foundry.py', PYTHON_STARTER],
];

describe('python kit programs', () => {
  it('python/solutions and python/starters are the page’s own programs, byte for byte', () => {
    for (const [file, text] of FILES) {
      if (process.env.WRITE_PYTHON) writeFileSync(resolve(file), text);
      expect(readFileSync(resolve(file), 'utf8'), file).toBe(text);
    }
  });
});
