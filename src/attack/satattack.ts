/**
 * The oracle-guided SAT attack: Algorithm 1 of Subramanyan, Ray and Malik,
 * “Evaluating the Security of Logic Encryption Algorithms”, IEEE HOST 2015, §II-C.
 *
 *   1: i := 1
 *   2: F1 := C(X, K1, Y1) ∧ C(X, K2, Y2)
 *   3: while sat[Fi ∧ (Y1 ≠ Y2)]:
 *   4:   Xd_i := the X of that satisfying assignment       (a distinguishing input, DIP)
 *   5:   Yd_i := eval(Xd_i)                                (ask the activated chip)
 *   6:   Fi+1 := Fi ∧ C(Xd_i, K1, Yd_i) ∧ C(Xd_i, K2, Yd_i) (both keys must reproduce it)
 *   7:   i := i + 1
 *   9: KC := the K1 of a satisfying assignment of Fi
 *
 * What this module is given: the LOCKED netlist and an Oracle. Nothing else — no
 * key, no original netlist (invariant 1). Every DIP the solver returns is
 * re-evaluated on the circuit itself before it is used (invariant 3), and every
 * count on the page is counted here, by the code that does the work (invariant 4).
 *
 * The miter term (Y1 ≠ Y2) is guarded by an activation variable `act`, so line 3
 * solves F ∧ act and line 9 solves F ∧ ¬act on the same clauses.
 */
import { evaluate, keyBits, rowBits, bitsRow, validate, type Bit, type Netlist, type Gate } from '../circuit/netlist';
import { Cnf, encodeCircuit, xorVar, type Lit } from '../sat/cnf';
import { cdcl, type SatSolver, type SolveStats } from '../sat/solver';
import type { Oracle } from './oracle';

/** Key sizes up to this are also enumerated, so the page can count the keys each DIP rules out. */
export const ENUMERATE_UP_TO = 8;

export interface KeySpace {
  /** consistent[i] is true while key i (K0 most significant) agrees with every observation so far. */
  readonly consistent: boolean[];
  /** The iteration that ruled each key out (0 = still consistent). */
  readonly ruledAt: number[];
  readonly remaining: number;
  /** Distinct truth tables among the consistent keys: the equivalence classes still in play. */
  readonly classes: number;
}

export interface DipStep {
  readonly iteration: number;
  /** The distinguishing input, in input order, and as a row number. */
  readonly dip: Bit[];
  readonly dipRow: number;
  /** The two keys of the satisfying assignment. */
  readonly k1: Bit[];
  readonly k2: Bit[];
  /** The outputs the two keys give on the DIP, RE-EVALUATED on the circuit (not read from the solver). */
  readonly y1: Bit[];
  readonly y2: Bit[];
  /** The activated chip's answer. */
  readonly oracle: Bit[];
  readonly formula: { vars: number; clauses: number };
  readonly solver: SolveStats;
  readonly keysBefore?: number;
  readonly keysAfter?: number;
  readonly classesAfter?: number;
}

export type AttackStatus =
  | 'running'
  /** No DIP remains; `key` is a functionally correct key if the oracle was honest. */
  | 'done'
  /** The observations contradict every key: the oracle is not a fixed function this netlist computes. */
  | 'inconsistent'
  /** The iteration, time or conflict budget ran out first. Never a result. */
  | 'budget'
  /** The netlist has no key inputs. */
  | 'nothing';

export interface AttackState {
  readonly status: AttackStatus;
  readonly iterations: number;
  readonly queries: number;
  readonly steps: readonly DipStep[];
  readonly key?: Bit[];
  readonly space?: KeySpace;
  readonly finalFormula?: { vars: number; clauses: number };
}

export class AttackIntegrityError extends Error {}

export interface AttackOptions {
  readonly solver?: SatSolver;
  readonly maxIterations?: number;
  readonly timeBudgetMs?: number;
  readonly now?: () => number;
}

export class SatAttack {
  private readonly cnf = new Cnf();
  private readonly order: Gate[];
  private readonly x: Lit[];
  private readonly k1: Lit[];
  private readonly k2: Lit[];
  private readonly act: Lit;
  private readonly solver: SatSolver;
  private readonly maxIterations: number;
  private readonly deadline: number;
  private readonly now: () => number;
  private readonly tables: string[][] | null;
  private readonly consistent: boolean[] | null;
  private readonly ruledAt: number[] | null;
  private readonly stepsDone: DipStep[] = [];
  private status: AttackStatus = 'running';
  private key: Bit[] | undefined;
  private finalFormula: { vars: number; clauses: number } | undefined;

  constructor(
    private readonly locked: Netlist,
    private readonly oracle: Oracle,
    opts: AttackOptions = {},
  ) {
    this.order = validate(locked);
    this.solver = opts.solver ?? cdcl;
    this.maxIterations = opts.maxIterations ?? 64;
    this.now = opts.now ?? (() => performance.now());
    this.deadline = this.now() + (opts.timeBudgetMs ?? 10_000);
    const { cnf } = this;
    // Line 2: two copies of the locked circuit sharing X, with independent keys.
    this.x = locked.inputs.map(() => cnf.newVar());
    this.k1 = locked.keys.map(() => cnf.newVar());
    this.k2 = locked.keys.map(() => cnf.newVar());
    const y1 = encodeCircuit(cnf, locked, this.x, this.k1);
    const y2 = encodeCircuit(cnf, locked, this.x, this.k2);
    // The miter: Y1 ≠ Y2 means some output differs. d_j = y1_j ⊕ y2_j; the clause is (¬act ∨ d_0 ∨ d_1 ∨ …).
    const diffs = y1.map((a, j) => xorVar(cnf, a, y2[j]));
    this.act = cnf.newVar();
    cnf.add(-this.act, ...diffs);
    if (locked.keys.length === 0) this.status = 'nothing';
    if (locked.keys.length > 0 && locked.keys.length <= ENUMERATE_UP_TO) {
      const n = 2 ** locked.keys.length;
      const rows = 2 ** locked.inputs.length;
      this.tables = Array.from({ length: n }, (_, i) =>
        Array.from({ length: rows }, (_, r) => evaluate(locked, rowBits(r, locked.inputs.length), keyBits(i, locked.keys.length), this.order).join('')),
      );
      this.consistent = new Array(n).fill(true);
      this.ruledAt = new Array(n).fill(0);
    } else {
      this.tables = null;
      this.consistent = null;
      this.ruledAt = null;
    }
  }

  get state(): AttackState {
    return {
      status: this.status,
      iterations: this.stepsDone.length,
      queries: this.oracle.queries,
      steps: this.stepsDone,
      key: this.key,
      space: this.space(),
      finalFormula: this.finalFormula,
    };
  }

  private space(): KeySpace | undefined {
    if (!this.consistent || !this.tables || !this.ruledAt) return undefined;
    const live = this.consistent.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    return {
      consistent: [...this.consistent],
      ruledAt: [...this.ruledAt],
      remaining: live.length,
      classes: new Set(live.map((i) => this.tables![i].join(','))).size,
    };
  }

  private solveWith(extra: Lit): ReturnType<SatSolver['solve']> {
    const clauses = [...this.cnf.clauses, [extra]];
    const budgetLeft = this.deadline - this.now();
    if (budgetLeft <= 0) return { status: 'unknown', stats: { decisions: 0, propagations: 0, conflicts: 0, learned: 0 } };
    return this.solver.solve(this.cnf.nVars, clauses);
  }

  /** One pass of the while loop (lines 3–7), or the end of the algorithm (line 9). */
  step(): AttackState {
    if (this.status !== 'running') return this.state;
    if (this.stepsDone.length >= this.maxIterations || this.now() > this.deadline) {
      this.status = 'budget';
      return this.state;
    }
    const iteration = this.stepsDone.length + 1;
    const formula = { vars: this.cnf.nVars, clauses: this.cnf.clauses.length + 1 };
    const r = this.solveWith(this.act);
    if (r.status === 'unknown') {
      this.status = 'budget';
      return this.state;
    }
    if (r.status === 'unsat') return this.finish();
    const m = r.model;
    const bit = (l: Lit): Bit => (m[l] === 1 ? 1 : 0);
    const dip = this.x.map(bit);
    const k1 = this.k1.map(bit);
    const k2 = this.k2.map(bit);
    // Invariant 3: the DIP is re-checked on the circuit itself before it is used.
    const y1 = evaluate(this.locked, dip, k1, this.order);
    const y2 = evaluate(this.locked, dip, k2, this.order);
    if (y1.join('') === y2.join('')) {
      throw new AttackIntegrityError(`The solver's input ${dip.join('')} does not distinguish keys ${k1.join('')} and ${k2.join('')} on the circuit: both give ${y1.join('')}. Refusing to use it.`);
    }
    // Line 5: ask the chip.
    const yd = this.oracle.query(dip);
    // Line 6: both keys must reproduce the chip's answer on this input.
    for (const keyVars of [this.k1, this.k2]) {
      const xs = dip.map((b) => this.cnf.constant(b));
      const ys = encodeCircuit(this.cnf, this.locked, xs, keyVars);
      ys.forEach((l, j) => this.cnf.add(yd[j] ? l : -l));
    }
    let keysBefore: number | undefined;
    let keysAfter: number | undefined;
    let classesAfter: number | undefined;
    if (this.consistent && this.tables && this.ruledAt) {
      keysBefore = this.consistent.filter(Boolean).length;
      const row = bitsRow(dip);
      const want = yd.join('');
      this.consistent.forEach((c, i) => {
        if (c && this.tables![i][row] !== want) {
          this.consistent![i] = false;
          this.ruledAt![i] = iteration;
        }
      });
      const s = this.space()!;
      keysAfter = s.remaining;
      classesAfter = s.classes;
    }
    this.stepsDone.push({ iteration, dip, dipRow: bitsRow(dip), k1, k2, y1, y2, oracle: yd, formula, solver: r.stats, keysBefore, keysAfter, classesAfter });
    return this.state;
  }

  /** Line 9: no DIP remains; read K1 from a model of F alone. */
  private finish(): AttackState {
    this.finalFormula = { vars: this.cnf.nVars, clauses: this.cnf.clauses.length + 1 };
    const r = this.solveWith(-this.act);
    if (r.status === 'unknown') this.status = 'budget';
    else if (r.status === 'unsat') this.status = 'inconsistent';
    else {
      this.key = this.k1.map((l) => (r.model[l] === 1 ? 1 : 0) as Bit);
      this.status = 'done';
    }
    return this.state;
  }

  /** Run to the end (or the budget). */
  run(): AttackState {
    while (this.status === 'running') this.step();
    return this.state;
  }
}

/** Convenience: the whole attack in one call. */
export function satAttack(locked: Netlist, oracle: Oracle, opts?: AttackOptions): AttackState {
  return new SatAttack(locked, oracle, opts).run();
}

