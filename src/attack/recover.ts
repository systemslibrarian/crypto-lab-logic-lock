/**
 * Judging a recovered key, as the DESIGNER can (the attacker cannot): run the
 * locked netlist with the recovered key on every input pattern and compare it
 * with the original circuit. “Recovered” means functionally equivalent on all
 * 2^inputs patterns (invariant 2), never bitwise equality with the inserted key,
 * and the page reports both.
 */
import { bitString, evaluate, rowBits, validate, type Bit, type Netlist } from '../circuit/netlist';

export interface RecoveryRow {
  readonly row: number;
  readonly original: string;
  readonly unlocked: string;
  readonly ok: boolean;
}

export type RecoveryVerdict = 'correct-and-inserted' | 'correct-not-inserted' | 'wrong';

export interface RecoveryCheck {
  readonly rows: RecoveryRow[];
  readonly agree: number;
  readonly total: number;
  readonly functionallyCorrect: boolean;
  readonly bitwiseEqual: boolean;
  readonly differingBits: number[];
  readonly verdict: RecoveryVerdict;
}

export function checkRecovered(original: Netlist, locked: Netlist, recovered: readonly Bit[], inserted: readonly Bit[]): RecoveryCheck {
  const oo = validate(original);
  const lo = validate(locked);
  const total = 2 ** original.inputs.length;
  const rows: RecoveryRow[] = [];
  for (let r = 0; r < total; r++) {
    const x = rowBits(r, original.inputs.length);
    const a = evaluate(original, x, [], oo).join('');
    const b = evaluate(locked, x, recovered, lo).join('');
    rows.push({ row: r, original: a, unlocked: b, ok: a === b });
  }
  const agree = rows.filter((r) => r.ok).length;
  const bitwiseEqual = bitString(recovered) === bitString(inserted);
  const functionallyCorrect = agree === total;
  const differingBits = recovered.map((b, i) => (b !== inserted[i] ? i : -1)).filter((i) => i >= 0);
  const verdict: RecoveryVerdict = !functionallyCorrect ? 'wrong' : bitwiseEqual ? 'correct-and-inserted' : 'correct-not-inserted';
  return { rows, agree, total, functionallyCorrect, bitwiseEqual, differingBits, verdict };
}
