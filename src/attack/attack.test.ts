import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { C17 } from '../circuit/c17';
import { lock, parsePlacements, type KeyGateSpec } from '../circuit/lock';
import { evaluate, rowBits, type Bit, type Netlist } from '../circuit/netlist';
import { cdcl, type SatSolver } from '../sat/solver';
import { chipOracle, tamperedOracle, type Oracle } from './oracle';
import { AttackIntegrityError, SatAttack, satAttack } from './satattack';
import { checkRecovered } from './recover';
import { ref17, refRow } from '../testing/ref17';
import { seeded } from '../testing/seeded';

const KAT_A = '0001000100010000111111111111000000010001101110101111111111111010';

// Acceptance check C: at least ten structurally distinct placements of six key gates —
// cancelling pairs, reconvergent fan-out, gates feeding both outputs, outputs themselves.
export const CURATED: readonly string[] = [
  'N1, N3, N11, N16, N19, N23', //               spread over the circuit
  'N3>N10, N3>N11, N11>N16, N11>N19, N16>N22, N16>N23', // every branch of the reconvergent fan-out
  'N16, N16, N11, N11, N3, N3', //               three cancelling pairs
  'N22, N23, N10, N19, N2, N7', //               both outputs and the gates next to them
  'N1, N2, N3, N6, N7, N11', //                  the five inputs
  'N16, N16>N22, N16>N23, N11, N11>N16, N11>N19', // stems in series with their own branches; N16 feeds both outputs
  'N19, N19, N23, N23, N7, N7', //               pairs that reach only N23
  'N10, N10, N22, N1, N1, N3>N10', //            gates that reach only N22
  'N3, N3>N10, N3>N11, N6, N2, N7',
  'N11>N19, N7, N19, N23, N16>N23, N22',
  'N10, N11, N16, N19, N22, N23', //             every gate output
  'N6, N11>N16, N2, N16>N22, N10, N1',
];

function place(text: string, bits: readonly number[]): KeyGateSpec[] {
  return parsePlacements(C17, text).map((p, i) => ({ ...p, bit: bits[i] as Bit }));
}
const refLocks = (specs: KeyGateSpec[]) => specs.map((s) => ({ net: s.net, branch: s.branch, type: (s.bit ? 'XNOR' : 'XOR') as 'XOR' | 'XNOR' }));
/** The test's own judgement: the key unlocks c17 on all 32 inputs, by the independent model. */
const unlocksByRef = (specs: KeyGateSpec[], key: readonly number[]): boolean =>
  Array.from({ length: 32 }, (_, r) => ref17(refRow(r), refLocks(specs), key).join('')).join('') === KAT_A;

describe('the SAT attack (Subramanyan, Ray and Malik, Algorithm 1)', () => {
  it('SAT attack on twelve curated placements of six key gates: a functionally correct key, DIPs ≤ 32', () => {
    const rng = seeded(2015);
    for (const text of CURATED) {
      for (let trial = 0; trial < 4; trial++) {
        const bits = Array.from({ length: 6 }, () => (rng() < 0.5 ? 0 : 1));
        const specs = place(text, bits);
        const L = lock(C17, specs);
        const oracle = chipOracle(L.netlist, L.key);
        const s = satAttack(L.netlist, oracle);
        expect(s.status, text).toBe('done');
        expect(unlocksByRef(specs, s.key!), `${text} key ${s.key!.join('')}`).toBe(true);
        expect(s.iterations).toBeLessThanOrEqual(32);
        expect(oracle.queries).toBe(s.iterations);
        // Every DIP is a different input pattern.
        expect(new Set(s.steps.map((d) => d.dipRow)).size).toBe(s.iterations);
      }
    }
  });

  it('every DIP distinguishes its two keys on the circuit, and the chip’s answer is the true c17 output', () => {
    const specs = place(CURATED[0], [0, 1, 1, 0, 1, 0]);
    const L = lock(C17, specs);
    const s = satAttack(L.netlist, chipOracle(L.netlist, L.key));
    expect(s.iterations).toBeGreaterThan(0);
    for (const d of s.steps) {
      expect(ref17(d.dip, refLocks(specs), d.k1)).toEqual(d.y1);
      expect(ref17(d.dip, refLocks(specs), d.k2)).toEqual(d.y2);
      expect(d.y1).not.toEqual(d.y2);
      expect(d.oracle.join('')).toBe(KAT_A.slice(2 * d.dipRow, 2 * d.dipRow + 2));
      expect(d.dipRow).toBe(d.dip.reduce<number>((a, b) => a * 2 + b, 0));
    }
  });

  it('the key-space counts equal the test’s own enumeration after every DIP', () => {
    for (const text of CURATED.slice(0, 6)) {
      const specs = place(text, [1, 0, 0, 1, 1, 0]);
      const L = lock(C17, specs);
      const s = satAttack(L.netlist, chipOracle(L.netlist, L.key));
      const seen: number[] = [];
      let live: number[] = Array.from({ length: 64 }, (_, i) => i);
      for (const d of s.steps) {
        seen.push(d.dipRow);
        expect(d.keysBefore).toBe(live.length);
        // Keys (K0 most significant) that agree with the chip on every DIP so far, by the independent model.
        live = live.filter((i) => seen.every((r) => ref17(refRow(r), refLocks(specs), rowBits(i, 6)).join('') === KAT_A.slice(2 * r, 2 * r + 2)));
        expect(d.keysAfter, text).toBe(live.length);
        expect(d.keysAfter!).toBeLessThan(d.keysBefore!);
      }
      // When no DIP is left, every remaining key unlocks the chip: one equivalence class.
      expect(live.every((i) => unlocksByRef(specs, rowBits(i, 6)))).toBe(true);
      expect(s.space!.classes).toBe(1);
      expect(s.space!.remaining).toBe(live.length);
    }
  });

  it('the negative-claim fixture: two XNOR key gates in series on N16 — recovered 00, inserted 11, functionally correct', () => {
    const specs = place('N16, N16', [1, 1]);
    const L = lock(C17, specs);
    expect(L.key).toEqual([1, 1]);
    const s = satAttack(L.netlist, chipOracle(L.netlist, L.key));
    expect(s.status).toBe('done');
    expect(s.key).toEqual([0, 0]);
    expect(unlocksByRef(specs, s.key!)).toBe(true);
    const c = checkRecovered(C17, L.netlist, s.key!, L.key);
    expect(c.functionallyCorrect).toBe(true);
    expect(c.agree).toBe(32);
    expect(c.bitwiseEqual).toBe(false);
    expect(c.differingBits).toEqual([0, 1]);
    expect(c.verdict).toBe('correct-not-inserted');
    // And the other outcomes of the same judgement.
    expect(checkRecovered(C17, L.netlist, [1, 1], L.key).verdict).toBe('correct-and-inserted');
    const wrong = checkRecovered(C17, L.netlist, [0, 1], L.key);
    expect(wrong.verdict).toBe('wrong');
    expect(wrong.agree).toBe(32 - Array.from({ length: 32 }, (_, r) => Number(ref17(refRow(r), refLocks(specs), [0, 1]).join('') !== KAT_A.slice(2 * r, 2 * r + 2))).reduce((a, b) => a + b, 0));
  });

  it('fail-closed: zero key gates — nothing to attack, and no query is made', () => {
    const oracle = chipOracle(C17, []);
    const s = satAttack(C17, oracle);
    expect(s.status).toBe('nothing');
    expect(s.iterations).toBe(0);
    expect(oracle.queries).toBe(0);
  });

  it('fail-closed: a key gate nothing can observe — no DIP at iteration 1, and every key is correct', () => {
    // y = a AND (a OR (b ⊕ K0)) = a, whatever K0 is: the key gate cannot reach the output.
    const absorb: Netlist = {
      name: 'absorption', inputs: ['a', 'b'], keys: ['K0'], outputs: ['y'],
      gates: [{ out: 'bk', type: 'XOR', ins: ['b', 'K0'] }, { out: 'o', type: 'OR', ins: ['a', 'bk'] }, { out: 'y', type: 'AND', ins: ['a', 'o'] }],
    };
    const oracle = chipOracle(absorb, [1]);
    const s = satAttack(absorb, oracle);
    expect(s.status).toBe('done');
    expect(s.iterations).toBe(0);
    expect(oracle.queries).toBe(0);
    expect(s.space!.remaining).toBe(2);
    expect(s.space!.classes).toBe(1);
    for (const k of [0, 1]) for (let r = 0; r < 4; r++) expect(evaluate(absorb, rowBits(r, 2), [k])[0]).toBe(r >> 1);
    // Every wire of c17 is observable: one key gate anywhere always yields a DIP at iteration 1.
    for (const w of ['N1', 'N2', 'N3', 'N6', 'N7', 'N10', 'N11', 'N16', 'N19', 'N22', 'N23']) {
      const L = lock(C17, [{ net: w, bit: 0 }]);
      expect(satAttack(L.netlist, chipOracle(L.netlist, L.key)).iterations, w).toBe(1);
    }
  });

  it('fail-closed: a tampered oracle that is not a fixed function — the solver reports UNSAT and no key', () => {
    const specs = place(CURATED[0], [0, 1, 1, 0, 1, 0]);
    const L = lock(C17, specs);
    const s = satAttack(L.netlist, tamperedOracle(L.netlist, L.key));
    expect(s.status).toBe('inconsistent');
    expect(s.key).toBeUndefined();
    expect(s.space!.remaining).toBe(0);
  });

  it('fail-closed: a budget too small — not finished, and no key is reported', () => {
    const specs = place(CURATED[0], [0, 1, 1, 0, 1, 0]);
    const L = lock(C17, specs);
    const s = satAttack(L.netlist, chipOracle(L.netlist, L.key), { maxIterations: 2 });
    expect(s.status).toBe('budget');
    expect(s.key).toBeUndefined();
    let t = 0;
    const slow = satAttack(L.netlist, chipOracle(L.netlist, L.key), { now: () => (t += 1000), timeBudgetMs: 2500 });
    expect(slow.status).toBe('budget');
    expect(slow.key).toBeUndefined();
  });

  it('fail-closed: a solver whose input does not distinguish the keys on the circuit is refused (invariant 3)', () => {
    const specs = place(CURATED[0], [0, 1, 1, 0, 1, 0]);
    const L = lock(C17, specs);
    // Variables are allocated x (5), then K1 (6), then K2 (6). This solver answers honestly,
    // then overwrites K2 with K1, so its "DIP" cannot separate the two keys.
    const lying: SatSolver = {
      solve(n, clauses, o) {
        const r = cdcl.solve(n, clauses, o);
        if (r.status === 'sat') for (let i = 0; i < 6; i++) r.model[12 + i] = r.model[6 + i];
        return r;
      },
    };
    const oracle = chipOracle(L.netlist, L.key);
    expect(() => new SatAttack(L.netlist, oracle, { solver: lying }).step()).toThrow(AttackIntegrityError);
    expect(oracle.queries).toBe(0);
  });

  it('invariant 1: the attack is given the locked netlist and an oracle that offers query alone', () => {
    const L = lock(C17, place('N1, N7', [1, 0]));
    const oracle: Oracle = chipOracle(L.netlist, L.key);
    expect(Object.keys(oracle).sort()).toEqual(['label', 'queries', 'query']);
    expect(Object.isFrozen(oracle)).toBe(true);
    expect(JSON.stringify(oracle)).not.toContain('"key"');
    const source = readFileSync(resolve('src/attack/satattack.ts'), 'utf8');
    expect(source).not.toMatch(/from '\.\.\/circuit\/(lock|c17)'|from '\.\/recover'/);
    expect(SatAttack.length).toBe(2); // (locked, oracle), options aside
  });
});
