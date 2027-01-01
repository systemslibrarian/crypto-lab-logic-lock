import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { C17 } from './c17';
import { lock, MAX_KEY_GATES, parsePlacements, PlacementError, wiresOf, type KeyGateSpec } from './lock';
import { evaluate, NetlistError, parseBench, rowBits, truthTable, validate, gateFn, type Bit, type Netlist } from './netlist';
import { ref17, refRow } from '../testing/ref17';
import { seeded } from '../testing/seeded';

// Acceptance check A (brief): rows 0…31 with N1 most significant, outputs N22 N23 concatenated.
const KAT_A = '0001000100010000111111111111000000010001101110101111111111111010';
const KAT_A_SHA256 = 'd3346ea82ad81111239f6c090ebe06e8687c1d61a6fadb909034a390923d3b5c';

const typeOf = (s: KeyGateSpec): 'XOR' | 'XNOR' => (s.bit === 0 ? 'XOR' : 'XNOR');

describe('c17 and its netlist', () => {
  it('c17 truth table matches the brief KAT (string and SHA-256), and the independent model', () => {
    const tt = truthTable(C17, []).join('');
    expect(tt).toBe(KAT_A);
    expect(createHash('sha256').update(tt, 'ascii').digest('hex')).toBe(KAT_A_SHA256);
    expect(Array.from({ length: 32 }, (_, r) => ref17(refRow(r), [], []).join('')).join('')).toBe(KAT_A);
    expect(C17.inputs).toEqual(['N1', 'N2', 'N3', 'N6', 'N7']);
    expect(C17.outputs).toEqual(['N22', 'N23']);
    expect(C17.gates.map((g) => `${g.out}=${g.type}(${g.ins.join(',')})`)).toEqual([
      'N10=NAND(N1,N3)', 'N11=NAND(N3,N6)', 'N16=NAND(N2,N11)', 'N19=NAND(N11,N7)', 'N22=NAND(N10,N16)', 'N23=NAND(N16,N19)',
    ]);
  });

  it('gate functions: every two-input truth table', () => {
    const tables: Record<string, string> = { AND: '0001', NAND: '1110', OR: '0111', NOR: '1000', XOR: '0110', XNOR: '1001' };
    for (const [t, want] of Object.entries(tables)) {
      expect([[0, 0], [0, 1], [1, 0], [1, 1]].map((v) => gateFn(t as never, v as Bit[])).join(''), t).toBe(want);
    }
    expect(gateFn('NOT', [0])).toBe(1);
    expect(gateFn('BUF', [1])).toBe(1);
    expect(gateFn('AND', [1, 1, 1, 0])).toBe(0);
  });

  it('XOR key gate passes at 0, XNOR at 1: every placement of 1–8 key gates with the inserted key equals c17', () => {
    const wires = wiresOf(C17);
    expect(wires.length).toBe(17); // 11 stems + 6 branches (N3, N11 and N16 each fan out twice)
    const rng = seeded(17);
    let placements = 0;
    // Every single wire with both gate types, then 400 random placements of 1–8 gates.
    const cases: KeyGateSpec[][] = wires.flatMap((w) => [[{ ...w, bit: 0 as Bit }], [{ ...w, bit: 1 as Bit }]]);
    for (let t = 0; t < 400; t++) {
      const n = 1 + Math.floor(rng() * MAX_KEY_GATES);
      cases.push(Array.from({ length: n }, () => ({ ...wires[Math.floor(rng() * wires.length)], bit: (rng() < 0.5 ? 0 : 1) as Bit })));
    }
    for (const specs of cases) {
      const L = lock(C17, specs);
      expect(truthTable(L.netlist, L.key).join('')).toBe(KAT_A);
      // For a wrong key, the lab's row-by-row difference equals the independent model's.
      const wrong = L.key.map((b, i) => (i === 0 ? 1 - b : b)) as Bit[];
      const refLocks = specs.map((s) => ({ net: s.net, branch: s.branch, type: typeOf(s) }));
      for (let r = 0; r < 32; r++) {
        expect(evaluate(L.netlist, rowBits(r, 5), wrong).join(''), `${specs.map((s) => s.net + (s.branch ?? '')).join(' ')} row ${r}`).toBe(ref17(refRow(r), refLocks, wrong).join(''));
      }
      placements++;
    }
    expect(placements).toBe(434);
  });

  it('stem and branch: a stem key gate reaches every reader, a branch key gate only its own', () => {
    // A wrong key on N11's stem disturbs both N16 and N19; on the branch N11→N19 only N19's cone.
    const stem = lock(C17, [{ net: 'N11', bit: 0 }]);
    const branch = lock(C17, [{ net: 'N11', branch: 'N19', bit: 0 }]);
    expect(stem.netlist.gates.filter((g) => g.ins.includes('N11_k0')).map((g) => g.out).sort()).toEqual(['N16', 'N19']);
    expect(branch.netlist.gates.filter((g) => g.ins.includes('N11_k0')).map((g) => g.out)).toEqual(['N19']);
    expect(branch.netlist.gates.find((g) => g.out === 'N16')!.ins).toEqual(['N2', 'N11']);
    // A stem key gate on an output drives the output pin.
    expect(lock(C17, [{ net: 'N22', bit: 1 }]).netlist.outputs).toEqual(['N22_k0', 'N23']);
    // A stem and a branch on one net are in series on that branch.
    const both = lock(C17, [{ net: 'N16', branch: 'N23', bit: 1 }, { net: 'N16', bit: 0 }]);
    expect(both.netlist.gates.find((g) => g.out === 'N23')!.ins).toEqual(['N16_k0', 'N19']);
    expect(both.netlist.gates.find((g) => g.out === 'N16_k0')!.ins).toEqual(['N16_k1', 'K0']);
  });

  it('fail-closed: placements that are not wires, a missing branch, a key input, more than eight key gates', () => {
    const refuse = (text: string, msg: RegExp): void => {
      expect(() => parsePlacements(C17, text)).toThrow(PlacementError);
      expect(() => parsePlacements(C17, text)).toThrow(msg);
    };
    refuse('N5', /There is no wire N5 in c17/);
    refuse('N11>N22', /N11 has no branch into N22: it fans out to N16 and N19/);
    refuse('N22>N23', /N22 feeds no gate, only an output pin/);
    refuse('N1 N3', /is not a wire/);
    refuse('N1,N2,N3,N6,N7,N10,N11,N16,N19', /9 key gates asked for; this lab allows at most 8/);
    expect(() => lock(C17, Array.from({ length: 9 }, () => ({ net: 'N1', bit: 0 as Bit })))).toThrow(/At most 8/);
    const keyed = lock(C17, [{ net: 'N1', bit: 0 }]).netlist;
    expect(() => parsePlacements(keyed, 'K0')).toThrow(/K0 is a key input/);
    expect(parsePlacements(C17, '')).toEqual([]);
    expect(parsePlacements(C17, 'N16, N16, N11→N19, N3->N10')).toEqual([{ net: 'N16' }, { net: 'N16' }, { net: 'N11', branch: 'N19' }, { net: 'N3', branch: 'N10' }]);
  });

  it('fail-closed: netlist validation refuses a cycle, a dangling net, a double driver, an undriven fan-in or output', () => {
    const base = (gates: Netlist['gates'], outputs = ['y']): Netlist => ({ name: 't', inputs: ['a', 'b'], keys: [], outputs, gates });
    expect(() => validate(base([{ out: 'p', type: 'NAND', ins: ['a', 'q'] }, { out: 'q', type: 'NAND', ins: ['b', 'p'] }, { out: 'y', type: 'AND', ins: ['p', 'q'] }]))).toThrow(/Combinational cycle through p, q, y/);
    expect(() => validate(base([{ out: 'y', type: 'AND', ins: ['a', 'b'] }, { out: 'z', type: 'OR', ins: ['a', 'b'] }]))).toThrow(/Net z is dangling/);
    expect(() => validate(base([{ out: 'y', type: 'AND', ins: ['a', 'a'] }]))).toThrow(/Net b is dangling/);
    expect(() => validate(base([{ out: 'y', type: 'AND', ins: ['a', 'b'] }, { out: 'y', type: 'OR', ins: ['a', 'b'] }]))).toThrow(/driven twice/);
    expect(() => validate(base([{ out: 'y', type: 'AND', ins: ['a', 'c'] }]))).toThrow(/reads c, which nothing drives/);
    expect(() => validate(base([{ out: 'y', type: 'AND', ins: ['a', 'b'] }], ['y', 'w']))).toThrow(/Output w is not driven/);
    expect(() => validate(base([{ out: 'y', type: 'XOR', ins: ['a', 'b', 'a'] }]))).toThrow(/has 3 inputs/);
    expect(() => parseBench('x', 'INPUT(a)\nfoo bar')).toThrow(NetlistError);
    expect(() => parseBench('x', 'INPUT(a)\nOUTPUT(y)\ny = MUX(a, a)')).toThrow(/not a .bench line/);
    expect(() => evaluate(C17, [1, 0], [])).toThrow(/Expected 5 input bits/);
  });
});

// Review of 2027-01-01, finding L3. Expected by hand: Y = NAND(A, B) ⊕ K0 ⊕ K1 ⊕ 1.
// NAND over rows 00, 01, 10, 11 is 1110; keys 01 and 10 keep it, keys 00 and 11 invert it to 0001.
describe('review L3: the four-key example', () => {
  it('review L3: four keys, two behaviours — 01 (inserted) and 10 both compute NAND, 00 and 11 compute AND', async () => {
    const { tinyExample, TINY, TINY_INSERTED } = await import('./tiny');
    const ex = tinyExample();
    expect(ex.design).toBe('1110');
    expect(ex.keys.map((k) => [k.key, k.outputs, k.correct])).toEqual([
      ['00', '0001', false],
      ['01', '1110', true],
      ['10', '1110', true],
      ['11', '0001', false],
    ]);
    expect(ex.classes).toBe(2);
    expect(TINY_INSERTED).toBe('01');
    expect(validate(TINY).map((g) => g.out)).toEqual(['w', 't', 'Y']);
  });
});
