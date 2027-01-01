import { describe, expect, it } from 'vitest';
import { C17 } from '../circuit/c17';
import { lock } from '../circuit/lock';
import { evaluate, keyBits, rowBits, type Bit } from '../circuit/netlist';
import { chipOracle } from './oracle';
import { satAttack } from './satattack';
import { agreement, ANTISAT, corruption, SARLOCK, spsRemoval } from './countermeasure';
import { ref17, refRow } from '../testing/ref17';

const c17 = (r: number): string => ref17(refRow(r), [], []).join('');
const flipFirst = (s: string): string => `${1 - Number(s[0])}${s[1]}`;

describe('point-function countermeasures', () => {
  it('SARLock: each wrong key corrupts exactly its own comparator pattern; the correct key corrupts nothing', () => {
    for (const n of [2, 3, 4, 5]) {
      const ks = Array.from({ length: n }, (_, i) => ((0b10110 >> i) & 1) as Bit);
      const net = SARLOCK.build(C17, n, ks);
      for (let k = 0; k < 2 ** n; k++) {
        const key = keyBits(k, n);
        const isKs = key.join('') === ks.join('');
        for (let r = 0; r < 32; r++) {
          const x = refRow(r);
          // O = F(I) ⊕ [(I == K) ∧ (K ≠ ks)], I being the first n inputs (Yasin et al., §2.5 and §5.1).
          const hit = !isKs && x.slice(0, n).join('') === key.join('');
          expect(evaluate(net, x, key).join(''), `n=${n} key ${key.join('')} row ${r}`).toBe(hit ? flipFirst(c17(r)) : c17(r));
        }
      }
    }
  });

  it('SARLock DIP count is 2^n − 1 for n = 2…5, and the attack still finds the correct key', () => {
    // Derivation: keys K1, K2 differ on input X only when exactly one of them equals X's first n bits
    // and is wrong; the chip's answer then rules out that key alone. No X whose first n bits equal ks
    // is ever a DIP. All 2^n − 1 wrong keys must go, one per DIP.
    const expected: Record<number, number> = { 2: 3, 3: 7, 4: 15, 5: 31 };
    for (const n of [2, 3, 4, 5]) {
      expect(SARLOCK.expectedDips(n)).toBe(expected[n]);
      const ks = Array.from({ length: n }, (_, i) => ((0b01101 >> i) & 1) as Bit);
      const net = SARLOCK.build(C17, n, ks);
      const s = satAttack(net, chipOracle(net, ks));
      expect(s.status).toBe('done');
      expect(s.iterations, `n=${n}`).toBe(expected[n]);
      expect(s.key).toEqual(ks);
    }
  });

  it('Anti-SAT: a key is correct exactly when Kl1 = Kl2, and the DIP count is 2^n (Theorem 1 bound, attained)', () => {
    const expected: Record<number, number> = { 2: 4, 3: 8, 4: 16, 5: 32 };
    for (const n of [2, 3, 4]) {
      const a = Array.from({ length: n }, (_, i) => ((0b1011 >> i) & 1) as Bit);
      const net = ANTISAT.build(C17, n, [...a, ...a]);
      for (let k = 0; k < 2 ** (2 * n); k++) {
        const key = keyBits(k, 2 * n);
        const k1 = key.slice(0, n).join('');
        const k2 = key.slice(n).join('');
        for (let r = 0; r < 32; r++) {
          const x = refRow(r);
          // Y = AND(X ⊕ Kl1) ∧ NAND(X ⊕ Kl2): 1 when X = ¬Kl1 and X ≠ ¬Kl2.
          const notX = x.slice(0, n).map((b) => 1 - b).join('');
          const y = notX === k1 && notX !== k2;
          expect(evaluate(net, x, key).join('')).toBe(y ? flipFirst(c17(r)) : c17(r));
        }
        void k2;
      }
    }
    for (const n of [2, 3, 4, 5]) {
      expect(ANTISAT.expectedDips(n)).toBe(expected[n]);
      const a = Array.from({ length: n }, (_, i) => ((0b10011 >> i) & 1) as Bit);
      const net = ANTISAT.build(C17, n, [...a, ...a]);
      const s = satAttack(net, chipOracle(net, [...a, ...a]));
      expect(s.status).toBe('done');
      expect(s.iterations, `n=${n}`).toBe(expected[n]);
      expect(s.key!.slice(0, n)).toEqual(s.key!.slice(n));
    }
  });

  it('output corruption: 1 / 2^n of the rows for every wrong key of either block, against XOR locking', () => {
    for (const n of [2, 3, 4]) {
      const ks = Array.from({ length: n }, () => 1 as Bit);
      const sar = corruption(SARLOCK.build(C17, n, ks), C17, (k) => k.join('') === ks.join(''));
      expect(sar.wrongKeys).toBe(2 ** n - 1);
      expect(sar.corruptedRows).toBe((2 ** n - 1) * 2 ** (5 - n));
      const anti = corruption(ANTISAT.build(C17, n, [...ks, ...ks]), C17, (k) => k.slice(0, n).join('') === k.slice(n).join(''));
      expect(anti.wrongKeys).toBe(2 ** (2 * n) - 2 ** n);
      expect(anti.corruptedRows).toBe(anti.wrongKeys * 2 ** (5 - n));
    }
    // Four XOR key gates on the inputs: counted row by row with the independent model.
    const L = lock(C17, ['N1', 'N2', 'N3', 'N6'].map((net) => ({ net, bit: 0 as Bit })));
    const xor = corruption(L.netlist, C17, (k) => k.every((b) => b === 0));
    let rows = 0;
    for (let k = 1; k < 16; k++) for (let r = 0; r < 32; r++) if (ref17(refRow(r), ['N1', 'N2', 'N3', 'N6'].map((net) => ({ net, type: 'XOR' as const })), rowBits(k, 4)).join('') !== c17(r)) rows++;
    expect(xor.corruptedRows).toBe(rows);
    expect(xor.rate).toBeGreaterThan(0.25);
  });

  it('SPS removal: the picked gate has ADS = 1 − 2 · 0.5^n (Yasin et al., eq. 10), and stripping it restores c17 on 32 of 32 rows', () => {
    for (const cm of [SARLOCK, ANTISAT]) {
      for (const n of [2, 3, 4, 5]) {
        const key = Array.from({ length: cm.keyLength(n) }, () => 0 as Bit);
        const r = spsRemoval(cm.build(C17, n, key));
        expect(r.picked, `${cm.id} n=${n}`).toBe(cm.id === 'sarlock' ? 'flip' : 'Y');
        expect(r.ads[0].ads).toBeCloseTo(1 - 2 * 0.5 ** n, 12);
        expect(r.stripped).not.toBeNull();
        expect(r.stripped!.keys).toEqual([]);
        expect(agreement(r.stripped!, C17)).toBe(32);
        // Every input and key input has skew 0; an n-input AND of them has skew 0.5^n − 0.5.
        const s = new Map(r.skews.map((x) => [x.net, x.skew]));
        expect(s.get('N1')).toBe(0);
        expect(s.get('K0')).toBe(0);
        expect(s.get(cm.id === 'sarlock' ? 'eq' : 'B1')).toBeCloseTo(0.5 ** n - 0.5, 12);
      }
    }
    // A netlist with no block: the pick does not feed a lone XOR, so nothing is removed.
    const plain = spsRemoval(C17);
    expect(plain.stripped).toBeNull();
    expect(plain.reason).toMatch(/does not feed a single XOR/);
  });

  it('fail-closed: a block needs 2 to 5 comparator inputs and the right key length', () => {
    expect(() => SARLOCK.build(C17, 1, [0])).toThrow(/2 to 5/);
    expect(() => SARLOCK.build(C17, 6, [0, 0, 0, 0, 0, 0])).toThrow(/2 to 5/);
    expect(() => SARLOCK.build(C17, 3, [0, 0])).toThrow(/needs 3 key bits/);
    expect(() => ANTISAT.build(C17, 3, [0, 0, 0])).toThrow(/needs 6 key bits/);
  });
});
