/**
 * Conjunctive normal form and the Tseitin encoding of a netlist.
 *
 * Variables are 1, 2, 3, …; a literal is +v or −v (DIMACS convention). Each gate
 * z = f(a, b, …) gets its own variable and the clauses that force z to equal f:
 *
 *   AND:  (¬z ∨ a) for each input, and (z ∨ ¬a ∨ ¬b ∨ …)
 *   NAND: the same with z negated
 *   OR:   (z ∨ ¬a) for each input, and (¬z ∨ a ∨ b ∨ …)
 *   NOR:  the same with z negated
 *   XOR:  (¬z ∨ a ∨ b) (¬z ∨ ¬a ∨ ¬b) (z ∨ ¬a ∨ b) (z ∨ a ∨ ¬b)
 *   XNOR: the same with z negated
 *   NOT / BUF: z = ¬a / z = a, two clauses each
 *
 * An inverted fan-in `!a` simply uses the literal ¬a. Nothing else is added, so
 * any assignment that satisfies the clauses is a consistent simulation of the
 * circuit, and every simulation satisfies them.
 */
import { baseNet, isInverted, validate, type Netlist } from '../circuit/netlist';

export type Lit = number;
export type Clause = Lit[];

export class Cnf {
  nVars = 0;
  readonly clauses: Clause[] = [];
  newVar(): number {
    return ++this.nVars;
  }
  add(...lits: Lit[]): void {
    this.clauses.push(lits);
  }
  /** A fresh variable fixed to a constant by a unit clause. */
  constant(bit: number): Lit {
    const v = this.newVar();
    this.add(bit ? v : -v);
    return v;
  }
}

/** Clauses forcing z = type(ins). Exported so the tests can check each gate's truth table. */
export function encodeGate(cnf: Cnf, type: string, z: Lit, ins: readonly Lit[]): void {
  switch (type) {
    case 'AND':
    case 'NAND': {
      const o = type === 'AND' ? z : -z;
      for (const a of ins) cnf.add(-o, a);
      cnf.add(o, ...ins.map((a) => -a));
      return;
    }
    case 'OR':
    case 'NOR': {
      const o = type === 'OR' ? z : -z;
      for (const a of ins) cnf.add(o, -a);
      cnf.add(-o, ...ins);
      return;
    }
    case 'XOR':
    case 'XNOR': {
      const o = type === 'XOR' ? z : -z;
      const [a, b] = ins;
      cnf.add(-o, a, b);
      cnf.add(-o, -a, -b);
      cnf.add(o, -a, b);
      cnf.add(o, a, -b);
      return;
    }
    case 'NOT':
    case 'BUF': {
      const o = type === 'BUF' ? z : -z;
      cnf.add(-o, ins[0]);
      cnf.add(o, -ins[0]);
      return;
    }
    default:
      throw new Error(`No encoding for gate type ${type}.`);
  }
}

/**
 * One copy of the circuit. `x` and `k` give the literal for each input and key
 * input (shared variables, or constants). Returns the literal of every output.
 */
export function encodeCircuit(cnf: Cnf, net: Netlist, x: readonly Lit[], k: readonly Lit[]): Lit[] {
  const lit = new Map<string, Lit>();
  net.inputs.forEach((n, i) => lit.set(n, x[i]));
  net.keys.forEach((n, i) => lit.set(n, k[i]));
  for (const g of validate(net)) {
    const z = cnf.newVar();
    encodeGate(cnf, g.type, z, g.ins.map((f) => (isInverted(f) ? -lit.get(baseNet(f))! : lit.get(baseNet(f))!)));
    lit.set(g.out, z);
  }
  return net.outputs.map((o) => lit.get(o)!);
}

/** d = a ⊕ b as a fresh variable. */
export function xorVar(cnf: Cnf, a: Lit, b: Lit): Lit {
  const d = cnf.newVar();
  encodeGate(cnf, 'XOR', d, [a, b]);
  return d;
}
