/**
 * A two-input, two-key-gate circuit for the first exhibit (review of 2027-01-01, finding
 * L3): the smallest example of functional equivalence without key identity, computed
 * before any solver statistic appears.
 *
 *   w = NAND(A, B)        the design: Y should be NAND(A, B)
 *   t = XOR(w, K0)        key gate 1 (XOR: its correct bit is 0)
 *   Y = XNOR(t, K1)       key gate 2 (XNOR: its correct bit is 1)
 *
 * So Y = NAND(A, B) ⊕ K0 ⊕ K1 ⊕ 1. The designer inserts 01, but 10 locks the same
 * function: four keys, two behaviours.
 */
import { evaluate, keyBits, rowBits, type Netlist } from './netlist';

export const TINY: Netlist = {
  name: 'tiny',
  inputs: ['A', 'B'],
  keys: ['K0', 'K1'],
  outputs: ['Y'],
  gates: [
    { out: 'w', type: 'NAND', ins: ['A', 'B'], role: 'design' },
    { out: 't', type: 'XOR', ins: ['w', 'K0'], role: 'key' },
    { out: 'Y', type: 'XNOR', ins: ['t', 'K1'], role: 'key' },
  ],
};
export const TINY_INSERTED = '01';

export interface TinyExample {
  /** The design's own outputs, row 0 (A B = 00) to row 3. */
  readonly design: string;
  /** For each key (00, 01, 10, 11): its outputs on rows 0–3, and whether they equal the design's. */
  readonly keys: readonly { readonly key: string; readonly outputs: string; readonly correct: boolean }[];
  /** Distinct output columns among all keys: the equivalence classes ("behaviours"). */
  readonly classes: number;
}

export function tinyExample(): TinyExample {
  const rows = [0, 1, 2, 3].map((r) => rowBits(r, 2));
  const design = rows.map(([a, b]) => (a & b ? '0' : '1')).join('');
  const keys = [0, 1, 2, 3].map((i) => {
    const k = keyBits(i, 2);
    const outputs = rows.map((x) => evaluate(TINY, x, k).join('')).join('');
    return { key: k.join(''), outputs, correct: outputs === design };
  });
  return { design, keys, classes: new Set(keys.map((k) => k.outputs)).size };
}
