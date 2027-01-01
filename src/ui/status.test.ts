import { describe, expect, it } from 'vitest';
import { EQUIVALENT_NOT_IDENTICAL, INCONCLUSIVE, STATUS_LABEL } from './status';

// Review of 2027-01-01, finding L2: one label per status, no two alike, each saying what it means.
describe('review L2: attack status labels', () => {
  it('review L2: the five statuses have five different labels; inconclusive is not safe; finished is not identity', () => {
    const labels = Object.values(STATUS_LABEL);
    expect(Object.keys(STATUS_LABEL).sort()).toEqual(['budget', 'done', 'inconsistent', 'nothing', 'running']);
    expect(new Set(labels).size).toBe(5);
    // No label is a prefix of another, so a text match on one never matches a second.
    for (const a of labels) for (const b of labels) if (a !== b) expect(b.startsWith(a)).toBe(false);
    expect(STATUS_LABEL.budget).toMatch(/^Inconclusive/);
    expect(INCONCLUSIVE).toContain('not evidence that the lock is safe');
    expect(STATUS_LABEL.done).toContain('functionally equivalent');
    expect(EQUIVALENT_NOT_IDENTICAL).toContain('need not be the inserted key');
  });
});
