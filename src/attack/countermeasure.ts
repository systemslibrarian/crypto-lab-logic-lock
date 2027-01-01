/**
 * Point-function countermeasures to the SAT attack, and the removal attack on them.
 *
 * SARLock, as Yasin, Mazumdar, Sinanoglu and Rajendran describe it in “Removal
 * Attacks on Logic Locking and Camouflaging Techniques” (IEEE TETC; §2.5 and
 * §5.1): a comparator and a mask block are added to the intact original circuit.
 * The comparator raises a flip signal when the input equals the key; the mask
 * suppresses it when the key is the correct one, ks. So O = F(I) ⊕ flip, with
 *   flip = (I == K) ∧ ¬(K == ks).
 * Each wrong key corrupts the output on one comparator input pattern only.
 *
 * Anti-SAT, from Xie and Srivastava, “Mitigating SAT Attack on Logic Locking”
 * (CHES 2016; §4.1, Fig. 4(b) with g = AND): Y = g(X ⊕ Kl1) ∧ ḡ(X ⊕ Kl2), where
 * ḡ is the complement of g (a NAND here), and Y is XORed into one output. A key
 * is correct exactly when Kl1 = Kl2, which makes Y = 0 everywhere.
 *
 * Here both blocks read the first n primary inputs and flip the FIRST output.
 * Bit conventions: SARLock's key is K0…K(n−1); Anti-SAT's is Kl1 then Kl2.
 *
 * [extension] point: other blocks (for example CAS-Lock) would implement
 * `Countermeasure`. Not built here.
 */
import { baseNet, evaluate, evaluateNets, keyBits, rowBits, validate, type Bit, type Gate, type Netlist } from '../circuit/netlist';

export interface Countermeasure {
  readonly id: 'sarlock' | 'antisat';
  readonly name: string;
  keyLength(n: number): number;
  /** Add the block to `base` with the designer's correct key. */
  build(base: Netlist, n: number, correct: readonly Bit[]): Netlist;
  /** The number of DIPs the SAT attack needs, derived from the construction (see the tests). */
  expectedDips(n: number): number;
}

function checkN(base: Netlist, n: number): void {
  if (!Number.isInteger(n) || n < 2 || n > base.inputs.length) throw new RangeError(`The block needs 2 to ${base.inputs.length} comparator inputs; got ${n}.`);
}

/** Replace the first output by out ⊕ flip. */
function xorIntoFirstOutput(base: Netlist, extra: Gate[], keys: string[], flip: string, name: string): Netlist {
  const out = base.outputs[0];
  const protectedOut = `${out}_p`;
  const gates = [...base.gates, ...extra, { out: protectedOut, type: 'XOR' as const, ins: [out, flip], role: 'block' as const }];
  return { name, inputs: base.inputs, keys, outputs: [protectedOut, ...base.outputs.slice(1)], gates };
}

export const SARLOCK: Countermeasure = {
  id: 'sarlock',
  name: 'SARLock',
  keyLength: (n) => n,
  build(base, n, ks) {
    checkN(base, n);
    if (ks.length !== n) throw new RangeError(`SARLock with n = ${n} needs ${n} key bits.`);
    const keys = Array.from({ length: n }, (_, i) => `K${i}`);
    const g: Gate[] = [];
    // Comparator: eq = AND_i XNOR(I_i, K_i) — 1 exactly when the input equals the key.
    for (let i = 0; i < n; i++) g.push({ out: `cmp${i}`, type: 'XNOR', ins: [base.inputs[i], keys[i]], role: 'block' });
    g.push({ out: 'eq', type: 'AND', ins: keys.map((_, i) => `cmp${i}`), role: 'block' });
    // Mask: 0 exactly when K == ks. The correct key is hard-wired here as the pattern of inverted inputs.
    g.push({ out: 'mask', type: 'NAND', ins: keys.map((k, i) => (ks[i] ? k : `!${k}`)), role: 'block' });
    g.push({ out: 'flip', type: 'AND', ins: ['eq', 'mask'], role: 'block' });
    return xorIntoFirstOutput(base, g, keys, 'flip', `${base.name} + SARLock (${n}-bit)`);
  },
  // Each wrong key corrupts only its own comparator pattern, and no DIP ever has the
  // correct key's pattern, so each DIP rules out exactly one of the 2^n − 1 wrong keys.
  expectedDips: (n) => 2 ** n - 1,
};

export const ANTISAT: Countermeasure = {
  id: 'antisat',
  name: 'Anti-SAT',
  keyLength: (n) => 2 * n,
  build(base, n, key) {
    checkN(base, n);
    if (key.length !== 2 * n) throw new RangeError(`Anti-SAT with n = ${n} needs ${2 * n} key bits.`);
    void key; // any key with Kl1 = Kl2 is correct; the block's structure does not depend on which
    const keys = Array.from({ length: 2 * n }, (_, i) => `K${i}`);
    const g: Gate[] = [];
    for (let i = 0; i < n; i++) {
      g.push({ out: `a${i}`, type: 'XOR', ins: [base.inputs[i], keys[i]], role: 'block' });
      g.push({ out: `b${i}`, type: 'XOR', ins: [base.inputs[i], keys[n + i]], role: 'block' });
    }
    g.push({ out: 'B1', type: 'AND', ins: Array.from({ length: n }, (_, i) => `a${i}`), role: 'block' });
    g.push({ out: 'B2', type: 'NAND', ins: Array.from({ length: n }, (_, i) => `b${i}`), role: 'block' });
    g.push({ out: 'Y', type: 'AND', ins: ['B1', 'B2'], role: 'block' });
    return xorIntoFirstOutput(base, g, keys, 'Y', `${base.name} + Anti-SAT (2 × ${n}-bit)`);
  },
  // Xie and Srivastava, §4.2, Theorem 1: with output-one count p = 1 the number of
  // iterations is at least (2^2n − 2^n) / (1 · (2^n − 1)) = 2^n; and it is at most 2^n,
  // because a DIP never repeats the block's n-bit input. So exactly 2^n.
  expectedDips: (n) => 2 ** n,
};

export const COUNTERMEASURES = { sarlock: SARLOCK, antisat: ANTISAT } as const;

/** The fraction of (input, wrong key) pairs on which the output is wrong, by enumeration. */
export function corruption(locked: Netlist, original: Netlist, isCorrect: (k: Bit[]) => boolean): { wrongKeys: number; corruptedRows: number; rowsPerKey: number; rate: number } {
  const lo = validate(locked);
  const oo = validate(original);
  const rows = 2 ** locked.inputs.length;
  let wrongKeys = 0;
  let corruptedRows = 0;
  for (let i = 0; i < 2 ** locked.keys.length; i++) {
    const k = keyBits(i, locked.keys.length);
    if (isCorrect(k)) continue;
    wrongKeys++;
    for (let r = 0; r < rows; r++) {
      const x = rowBits(r, locked.inputs.length);
      if (evaluate(locked, x, k, lo).join('') !== evaluate(original, x, [], oo).join('')) corruptedRows++;
    }
  }
  return { wrongKeys, corruptedRows, rowsPerKey: rows, rate: wrongKeys ? corruptedRows / (wrongKeys * rows) : 0 };
}

export interface SkewRow {
  readonly net: string;
  /** Pr[net = 1] over all inputs and all keys, as an exact fraction count / total. */
  readonly ones: number;
  readonly total: number;
  readonly skew: number;
}

export interface RemovalResult {
  readonly skews: SkewRow[];
  /** Each two-input gate's absolute difference of input skews (ADS), largest first. */
  readonly ads: { gate: string; ads: number }[];
  /** The gate the signal-probability-skew attack picks: the largest ADS. */
  readonly picked: string;
  /** The netlist with that gate's output tied to 0 and the unused logic pruned, or null if the pick cannot be removed. */
  readonly stripped: Netlist | null;
  readonly reason: string;
}

/**
 * The signal probability skew (SPS) attack of Yasin et al. (§2.6 and §3.3), on the
 * netlist alone — no chip needed. Skew s = Pr[x = 1] − 0.5, computed here EXACTLY
 * by enumerating every input and every key (the paper propagates it gate by gate
 * assuming independent inputs). The gate whose two inputs have the largest
 * absolute difference of skew is taken as the block's output; it is tied to 0,
 * the logic that fed only it is deleted, and what is left is the design.
 */
export function spsRemoval(locked: Netlist): RemovalResult {
  const order = validate(locked);
  const ones = new Map<string, number>();
  const rows = 2 ** locked.inputs.length;
  const keys = 2 ** locked.keys.length;
  for (let i = 0; i < keys; i++) {
    const k = keyBits(i, locked.keys.length);
    for (let r = 0; r < rows; r++) {
      const v = evaluateNets(locked, rowBits(r, locked.inputs.length), k, order);
      for (const [n, b] of v) ones.set(n, (ones.get(n) ?? 0) + b);
    }
  }
  const total = rows * keys;
  const skewOf = (n: string): number => ones.get(n)! / total - 0.5;
  const skews = [...ones.keys()].map((net) => ({ net, ones: ones.get(net)!, total, skew: skewOf(net) }));
  const ads = locked.gates
    .filter((g) => g.ins.length === 2)
    .map((g) => {
      const s = g.ins.map((f) => (f.startsWith('!') ? -skewOf(baseNet(f)) : skewOf(baseNet(f))));
      return { gate: g.out, ads: Math.abs(s[0] - s[1]) };
    })
    .sort((a, b) => b.ads - a.ads || a.gate.localeCompare(b.gate));
  const picked = ads[0].gate;
  const readers = locked.gates.filter((g) => g.ins.some((f) => baseNet(f) === picked));
  if (readers.length !== 1 || readers[0].type !== 'XOR' || locked.outputs.includes(picked)) {
    return { skews, ads, picked, stripped: null, reason: `${picked} does not feed a single XOR, so tying it to 0 cannot remove a flip signal.` };
  }
  // Tie the picked signal to 0: XOR(a, 0) = a, so the XOR becomes a buffer of its other input.
  const xor = readers[0];
  const other = xor.ins.find((f) => baseNet(f) !== picked)!;
  let gates: Gate[] = locked.gates.map((g) => (g === xor ? { out: g.out, type: 'BUF', ins: [other], role: 'design' } : g));
  // Prune: keep only gates in the fan-in cone of the outputs.
  const need = new Set<string>(locked.outputs);
  for (let changed = true; changed; ) {
    changed = false;
    for (const g of gates) if (need.has(g.out)) for (const f of g.ins) if (!need.has(baseNet(f))) { need.add(baseNet(f)); changed = true; }
  }
  gates = gates.filter((g) => need.has(g.out));
  const stripped: Netlist = { name: `${locked.name}, block removed`, inputs: locked.inputs, keys: locked.keys.filter((k) => need.has(k)), outputs: locked.outputs, gates };
  try {
    validate(stripped);
  } catch (e) {
    return { skews, ads, picked, stripped: null, reason: (e as Error).message };
  }
  return { skews, ads, picked, stripped, reason: `Tied ${picked} to 0 and deleted the ${locked.gates.length - gates.length} gates that fed only it.` };
}

/** Rows (of 2^inputs) on which two key-free netlists agree. */
export function agreement(a: Netlist, b: Netlist): number {
  const oa = validate(a);
  const ob = validate(b);
  let same = 0;
  for (let r = 0; r < 2 ** a.inputs.length; r++) {
    const x = rowBits(r, a.inputs.length);
    if (evaluate(a, x, new Array(a.keys.length).fill(0), oa).join('') === evaluate(b, x, new Array(b.keys.length).fill(0), ob).join('')) same++;
  }
  return same;
}
