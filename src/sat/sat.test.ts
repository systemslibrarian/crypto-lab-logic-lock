import { describe, expect, it } from 'vitest';
import { Cnf, encodeCircuit, encodeGate, type Clause } from './cnf';
import { satisfies, solve } from './solver';
import { C17 } from '../circuit/c17';
import { seeded } from '../testing/seeded';

/** Brute force over every assignment: the independent oracle for the solver. */
function bruteForce(n: number, clauses: Clause[]): boolean {
  for (let m = 0; m < 2 ** n; m++) {
    const model = new Int8Array(n + 1);
    for (let v = 1; v <= n; v++) model[v] = (m >> (v - 1)) & 1;
    if (satisfies(model, clauses)) return true;
  }
  return false;
}

// Each gate's function written out here, not imported.
const FN: Record<string, (v: number[]) => number> = {
  AND: (v) => Number(v.every(Boolean)),
  NAND: (v) => Number(!v.every(Boolean)),
  OR: (v) => Number(v.some(Boolean)),
  NOR: (v) => Number(!v.some(Boolean)),
  XOR: (v) => v[0] ^ v[1],
  XNOR: (v) => 1 ^ v[0] ^ v[1],
  NOT: (v) => 1 - v[0],
  BUF: (v) => v[0],
};

describe('Tseitin encoding and the CDCL solver', () => {
  it('each gate encoding has exactly the gate truth table', () => {
    for (const [type, f] of Object.entries(FN)) {
      for (const arity of type === 'NOT' || type === 'BUF' ? [1] : type.startsWith('X') ? [2] : [2, 3]) {
        // Variables 1..arity are inputs, arity+1 is z. The clauses with the inputs and z fixed
        // must be satisfiable exactly when z = f(inputs).
        for (let m = 0; m < 2 ** (arity + 1); m++) {
          const cnf = new Cnf();
          const ins = Array.from({ length: arity }, () => cnf.newVar());
          const z = cnf.newVar();
          encodeGate(cnf, type, z, ins);
          const bits = Array.from({ length: arity + 1 }, (_, i) => (m >> i) & 1);
          const model = new Int8Array(arity + 2);
          bits.forEach((b, i) => (model[i + 1] = b));
          expect(satisfies(model, cnf.clauses), `${type}/${arity} ${bits.join('')}`).toBe(bits[arity] === f(bits.slice(0, arity)));
        }
      }
    }
  });

  it('CDCL agrees with brute force on 400 random 3-CNFs, and every model satisfies every clause', () => {
    const rng = seeded(3);
    let sat = 0;
    for (let t = 0; t < 400; t++) {
      const n = 4 + Math.floor(rng() * 9);
      const m = Math.floor(n * (2 + rng() * 4));
      const clauses: Clause[] = Array.from({ length: m }, () => Array.from({ length: 3 }, () => (1 + Math.floor(rng() * n)) * (rng() < 0.5 ? 1 : -1)));
      const r = solve(n, clauses);
      expect(r.status === 'sat', `case ${t}`).toBe(bruteForce(n, clauses));
      if (r.status === 'sat') {
        sat++;
        expect(satisfies(r.model, clauses)).toBe(true);
      }
    }
    expect(sat).toBeGreaterThan(50);
    expect(sat).toBeLessThan(350);
  });

  it('is deterministic, handles units, empty clauses and tautologies, and reports unknown at its conflict budget', () => {
    const clauses: Clause[] = [[1, 2], [-1, 3], [-3, -2], [2, 3, -3]];
    const a = solve(3, clauses);
    const b = solve(3, clauses);
    expect(a.status).toBe('sat');
    expect(a.status === 'sat' && b.status === 'sat' && Array.from(a.model)).toEqual(b.status === 'sat' && Array.from(b.model));
    expect(solve(1, [[1], [-1]]).status).toBe('unsat');
    expect(solve(2, [[]]).status).toBe('unsat');
    // Pigeonhole 5 into 4 is unsatisfiable and needs many conflicts.
    const php: Clause[] = [];
    const v = (p: number, h: number): number => p * 4 + h + 1;
    for (let p = 0; p < 5; p++) php.push([0, 1, 2, 3].map((h) => v(p, h)));
    for (let h = 0; h < 4; h++) for (let p = 0; p < 5; p++) for (let q = p + 1; q < 5; q++) php.push([-v(p, h), -v(q, h)]);
    expect(solve(20, php).status).toBe('unsat');
    expect(solve(20, php, { maxConflicts: 3 }).status).toBe('unknown');
    expect(() => solve(2, [[3]])).toThrow(/out of range/);
  });

  it('the c17 encoding computes the c17 truth table (simulation by unit propagation)', () => {
    for (let r = 0; r < 32; r++) {
      const cnf = new Cnf();
      const x = [4, 3, 2, 1, 0].map((s) => cnf.constant((r >> s) & 1));
      const [y22, y23] = encodeCircuit(cnf, C17, x, []);
      const res = solve(cnf.nVars, cnf.clauses);
      expect(res.status).toBe('sat');
      if (res.status === 'sat') expect(`${res.model[y22]}${res.model[y23]}`).toBe('0001000100010000111111111111000000010001101110101111111111111010'.slice(2 * r, 2 * r + 2));
    }
  });
});
