/**
 * A small CDCL SAT solver, written out so it can be read.
 *
 *  - two watched literals per clause for unit propagation;
 *  - on a conflict, first-UIP clause learning and a non-chronological backjump;
 *  - decisions in a FIXED order (lowest-numbered unassigned variable, tried
 *    false first), so every run on the same clauses returns the same model —
 *    which is what lets the lab's fixtures and tests be exact.
 *
 * No restarts, no activity heuristics, no clause deletion: the formulas in this
 * lab have at most a few thousand clauses. `maxConflicts` bounds the work; a run
 * that reaches it returns `unknown`, never a guess.
 */
import type { Clause, Lit } from './cnf';

export interface SolveStats {
  decisions: number;
  propagations: number;
  conflicts: number;
  learned: number;
}

export type SolveResult =
  | { status: 'sat'; model: Int8Array; stats: SolveStats }
  | { status: 'unsat'; stats: SolveStats }
  | { status: 'unknown'; stats: SolveStats };

/** Something that decides a CNF. The attack takes one, so the tests can hand it a faulty one. */
export interface SatSolver {
  solve(nVars: number, clauses: readonly Clause[], opts?: { maxConflicts?: number }): SolveResult;
}

export function solve(nVars: number, input: readonly Clause[], opts: { maxConflicts?: number } = {}): SolveResult {
  const maxConflicts = opts.maxConflicts ?? 200_000;
  const stats: SolveStats = { decisions: 0, propagations: 0, conflicts: 0, learned: 0 };
  const value = new Int8Array(nVars + 1); // 0 unassigned, 1 true, -1 false
  const level = new Int32Array(nVars + 1);
  const reason: (Clause | null)[] = new Array(nVars + 1).fill(null);
  const trail: Lit[] = [];
  const trailLim: number[] = [];
  const clauses: Clause[] = [];
  const watches = new Map<Lit, Clause[]>();
  const watch = (l: Lit, c: Clause): void => {
    const w = watches.get(l);
    if (w) w.push(c);
    else watches.set(l, [c]);
  };
  const litVal = (l: Lit): number => (l > 0 ? value[l] : -value[-l]);
  const assign = (l: Lit, why: Clause | null): void => {
    const v = Math.abs(l);
    value[v] = l > 0 ? 1 : -1;
    level[v] = trailLim.length;
    reason[v] = why;
    trail.push(l);
  };

  // Load: drop tautologies and duplicate literals; empty clause → UNSAT; units go on the trail.
  for (const raw of input) {
    const c = [...new Set(raw)];
    if (c.some((l) => c.includes(-l))) continue;
    if (c.some((l) => l === 0 || Math.abs(l) > nVars)) throw new Error('Literal out of range.');
    if (c.length === 0) return { status: 'unsat', stats };
    if (c.length === 1) {
      const lv = litVal(c[0]);
      if (lv === -1) return { status: 'unsat', stats };
      if (lv === 0) assign(c[0], c);
      continue;
    }
    clauses.push(c);
    watch(c[0], c);
    watch(c[1], c);
  }

  let head = 0;
  /** Propagate; return a falsified clause, or null. */
  const propagate = (): Clause | null => {
    while (head < trail.length) {
      const falseLit = -trail[head++];
      const ws = watches.get(falseLit);
      if (!ws) continue;
      let i = 0;
      while (i < ws.length) {
        const c = ws[i];
        if (c[0] === falseLit) [c[0], c[1]] = [c[1], c[0]];
        if (litVal(c[0]) === 1) {
          i++;
          continue;
        }
        let moved = false;
        for (let j = 2; j < c.length; j++) {
          if (litVal(c[j]) !== -1) {
            [c[1], c[j]] = [c[j], c[1]];
            ws[i] = ws[ws.length - 1];
            ws.pop();
            watch(c[1], c);
            moved = true;
            break;
          }
        }
        if (moved) continue;
        if (litVal(c[0]) === -1) return c;
        stats.propagations++;
        assign(c[0], c);
        i++;
      }
    }
    return null;
  };

  const backtrack = (lvl: number): void => {
    if (trailLim.length <= lvl) return;
    const stop = trailLim[lvl];
    for (let i = trail.length - 1; i >= stop; i--) {
      const v = Math.abs(trail[i]);
      value[v] = 0;
      reason[v] = null;
    }
    trail.length = stop;
    trailLim.length = lvl;
    head = Math.min(head, stop);
  };

  /** First-UIP analysis: the learned clause (asserting literal first) and the level to jump to. */
  const analyze = (conflict: Clause): [Clause, number] => {
    const seen = new Uint8Array(nVars + 1);
    const learnt: Lit[] = [0];
    let counter = 0;
    let p: Lit = 0;
    let c: Clause | null = conflict;
    let idx = trail.length - 1;
    const cur = trailLim.length;
    do {
      for (const q of c!) {
        if (q === p) continue;
        const v = Math.abs(q);
        if (seen[v] || level[v] === 0) continue;
        seen[v] = 1;
        if (level[v] >= cur) counter++;
        else learnt.push(q);
      }
      while (!seen[Math.abs(trail[idx])]) idx--;
      p = trail[idx];
      c = reason[Math.abs(p)];
      seen[Math.abs(p)] = 0;
      idx--;
      counter--;
    } while (counter > 0);
    learnt[0] = -p;
    let back = 0;
    let at = 1;
    for (let i = 1; i < learnt.length; i++) {
      const lv = level[Math.abs(learnt[i])];
      if (lv > back) {
        back = lv;
        at = i;
      }
    }
    if (learnt.length > 1) [learnt[1], learnt[at]] = [learnt[at], learnt[1]];
    return [learnt, back];
  };

  let next = 1;
  for (;;) {
    const conflict = propagate();
    if (conflict) {
      stats.conflicts++;
      if (trailLim.length === 0) return { status: 'unsat', stats };
      if (stats.conflicts > maxConflicts) return { status: 'unknown', stats };
      const [learnt, back] = analyze(conflict);
      backtrack(back);
      next = 1;
      if (learnt.length === 1) {
        assign(learnt[0], learnt);
      } else {
        clauses.push(learnt);
        stats.learned++;
        watch(learnt[0], learnt);
        watch(learnt[1], learnt);
        assign(learnt[0], learnt);
      }
      continue;
    }
    while (next <= nVars && value[next] !== 0) next++;
    if (next > nVars) {
      const model = new Int8Array(nVars + 1);
      for (let v = 1; v <= nVars; v++) model[v] = value[v] === 1 ? 1 : 0;
      return { status: 'sat', model, stats };
    }
    stats.decisions++;
    trailLim.push(trail.length);
    assign(-next, null);
  }
}

export const cdcl: SatSolver = { solve };

/** Does a full assignment (model[v] ∈ {0,1}) satisfy every clause? */
export function satisfies(model: Int8Array, clauses: readonly Clause[]): boolean {
  return clauses.every((c) => c.some((l) => (l > 0 ? model[l] === 1 : model[-l] === 0)));
}
