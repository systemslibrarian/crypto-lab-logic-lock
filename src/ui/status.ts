/**
 * One label per attack status, shared by every panel that reports an attack (review of
 * 2027-01-01, finding L2). The statuses are mutually exclusive: an attack ends in exactly
 * one of them, and the words say what each does and does not mean. A budget that runs out
 * is inconclusive: it is not evidence that the lock is safe. "Finished" means the modelled
 * function is matched, not that the inserted key was found.
 */
import type { AttackStatus } from '../attack/satattack';
import { h, verdict } from './dom';

export const STATUS_LABEL: Readonly<Record<AttackStatus, string>> = {
  running: 'In progress',
  done: 'Finished: a functionally equivalent key',
  inconsistent: 'Inconsistent: no key fits every answer',
  budget: 'Inconclusive: the budget ran out',
  nothing: 'Nothing to attack',
};

/** The sentence every inconclusive verdict carries. */
export const INCONCLUSIVE = 'This is not a result, and not evidence that the lock is safe: no key is reported.';

/** The sentence every finished verdict carries. */
export const EQUIVALENT_NOT_IDENTICAL = 'It matches the modelled function; it need not be the inserted key.';

/** A verdict that opens with its status label and names its status in data-status. */
export function statusVerdict(status: AttackStatus, tone: 'pass' | 'fail' | 'alarm' | 'info', detail: string): HTMLElement {
  const v = tone === 'info'
    ? h('div', { class: 'verdict verdict-info', role: 'status' }, h('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, '…'), h('span', {}))
    : verdict(tone, '');
  (v.lastElementChild as HTMLElement).replaceChildren(h('strong', { class: 'status-label' }, STATUS_LABEL[status]), ` — ${detail}`);
  v.setAttribute('data-status', status);
  return v;
}

/** The scope line beside every count or comparison (finding L1). */
export function scopeLine(id: string): HTMLElement {
  return h('p', { class: 'callout callout-caveat scope-line', id },
    h('strong', {}, 'Small educational circuit. '),
    'c17 has 5 inputs and 6 gates, and the chip is simulated. These counts show how the attack works on it; they do not predict iterations, run time or resistance for production chips, real fabrication processes or obfuscated commercial netlists.');
}
