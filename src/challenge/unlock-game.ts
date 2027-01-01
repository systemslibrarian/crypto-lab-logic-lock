/**
 * The Challenge: you are the foundry. Unlock the chip.
 *
 * Each game draws a fresh secret circuit: c17's wiring (five inputs, six
 * two-input gates, two outputs) with every gate's function and every input's
 * inversion drawn at random, so its function is unknown to you. It is locked, and
 * you get the locked netlist (oracle.netlist()) and the activated chip
 * (oracle.query(x)), with a query budget. Return {"key": [bits]}: you win when
 * that key makes the locked netlist compute the secret circuit on all 32 inputs.
 *
 *  - xor-lock: six XOR key gates on six of the twelve gate-input wires. The
 *    designer hides each key bit by toggling the inversion of the wire's reader,
 *    so the netlist shows an XOR whatever the bit is, and the inversion marks are
 *    random anyway. 32 queries.
 *  - sarlock: no XOR key gates; a 4-bit SARLock block flips the first output
 *    (comparator on x0…x3, mask with the correct key hard-wired). 8 queries.
 *
 * Exact success of the worked program (the DIP loop, then — only if the budget
 * runs out — the key whose truth table is nearest every other remaining key's):
 * xor-lock 1 (a DIP is never a repeated input, so at most 32 are needed);
 * sarlock 1 (each wrong SARLock key differs from the correct one on 2 rows and
 * from every other wrong key on 4, so the correct key is the nearest).
 * The control (the DIP loop, then the lowest-numbered remaining key): xor-lock 1;
 * sarlock 9/16 (its DIPs take the comparator patterns 0, 1, 2, … in order,
 * skipping ks; after 8 of them the lowest remaining key is ks exactly when
 * ks ≤ 8).
 *
 * Encodings. An input x is an integer 0…31 whose bit i is input x_i. A key is a
 * list of 0/1, k0 first. query returns [y0, y1]. A fan-in written "!n" is n inverted.
 */
import type { StudentGame, StudentQuery, WireValue } from 'crypto-lab-hidden-bit/experiments';
import { evaluate, validate, type Bit, type Gate, type GateType, type Netlist } from '../circuit/netlist';

export const EXERCISES = {
  'xor-lock': { keyGates: 6, sarlock: 0, budget: 32, label: 'Six XOR key gates, 32 queries' },
  sarlock: { keyGates: 0, sarlock: 4, budget: 8, label: 'A 4-bit SARLock block, 8 queries' },
} as const satisfies Record<string, { keyGates: number; sarlock: number; budget: number; label: string }>;
export type ExerciseId = keyof typeof EXERCISES;

export const GAME_BYTES = 16;
export const INPUTS = 5;
export const TYPES: readonly GateType[] = ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
/** c17's wiring: gate g reads WIRING[g]; nets are x0…x4 and n0…n5. */
export const WIRING: readonly (readonly [string, string])[] = [
  ['x0', 'x2'], ['x2', 'x3'], ['x1', 'n1'], ['n1', 'x4'], ['n0', 'n2'], ['n2', 'n3'],
];

export interface GamePlatform {
  randomBytes(length: number): Uint8Array;
}
const webPlatform: GamePlatform = { randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

export const QUERY_MESSAGE = 'query takes one integer x from 0 to 31: bit i of x is input x_i.';
export const NETLIST_MESSAGE = 'netlist takes no arguments.';
export const BUDGET_MESSAGE = (n: number): string => `The query budget is ${n}; this game allows no more queries.`;
export const RETURN_MESSAGE = (n: number): string => `Return {"key": [...]}: a list of ${n} bits, each 0 or 1.`;
export const CLOSED_MESSAGE = 'This game is already closed.';

export interface UnlockAnswer {
  readonly key: readonly number[];
}

export interface WireNetlist {
  readonly inputs: string[];
  readonly keys: string[];
  readonly outputs: string[];
  readonly gates: { out: string; type: GateType; in: string[] }[];
  /** The exercise's query budget, so a program can plan. */
  readonly budget: number;
}

export interface Secret {
  /** The secret original circuit (design only, no keys). */
  readonly original: Netlist;
  /** The locked netlist the foundry receives. */
  readonly locked: Netlist;
  /** The designer's key. */
  readonly key: Bit[];
}

/** Build one game's circuits from its 16 random bytes. The Python kit does the same, byte for byte. */
export function secretOf(id: ExerciseId, bytes: Uint8Array): Secret {
  const ex = EXERCISES[id];
  if (!ex) throw new TypeError('Unknown construction.');
  const flag = (e: number): number => (bytes[6 + (e >> 3)] >> (e & 7)) & 1;
  const inv = (net: string, f: number): string => (f ? `!${net}` : net);
  const design: Gate[] = WIRING.map((w, g) => ({ out: `n${g}`, type: TYPES[bytes[g] % 6], ins: [inv(w[0], flag(2 * g)), inv(w[1], flag(2 * g + 1))], role: 'design' }));
  const inputs = Array.from({ length: INPUTS }, (_, i) => `x${i}`);
  const original: Netlist = { name: 'secret circuit', inputs, keys: [], outputs: ['n4', 'n5'], gates: design };
  // Six of the twelve gate-input wires, by a Fisher–Yates shuffle driven by bytes 8…13.
  const sites = Array.from({ length: 12 }, (_, e) => e);
  for (let i = 0; i < ex.keyGates; i++) {
    const j = i + (bytes[8 + i] % (12 - i));
    [sites[i], sites[j]] = [sites[j], sites[i]];
  }
  const chosen = sites.slice(0, ex.keyGates);
  const key: Bit[] = [];
  const keys: string[] = [];
  const gates: Gate[] = [];
  design.forEach((g, gi) => {
    const ins = [...g.ins];
    for (let p = 0; p < 2; p++) {
      const i = chosen.indexOf(2 * gi + p);
      if (i < 0) continue;
      const k = ((bytes[14] >> i) & 1) as Bit;
      const src = ins[p].replace(/^!/, '');
      gates.push({ out: `t${i}`, type: 'XOR', ins: [src, `k${i}`], role: 'key' });
      // t = src ⊕ k; the reader's inversion is toggled by k, so with the right key it sees what it saw before.
      const f = (ins[p].startsWith('!') ? 1 : 0) ^ k;
      ins[p] = inv(`t${i}`, f);
      key[i] = k;
    }
    gates.push({ ...g, ins });
  });
  for (let i = 0; i < ex.keyGates; i++) keys.push(`k${i}`);
  let outputs = ['n4', 'n5'];
  if (ex.sarlock) {
    const n = ex.sarlock;
    const ks = Array.from({ length: n }, (_, i) => ((bytes[15] >> i) & 1) as Bit);
    const sk = Array.from({ length: n }, (_, i) => `k${i}`);
    for (let i = 0; i < n; i++) gates.push({ out: `c${i}`, type: 'XNOR', ins: [`x${i}`, sk[i]], role: 'block' });
    gates.push({ out: 'e', type: 'AND', ins: sk.map((_, i) => `c${i}`), role: 'block' });
    gates.push({ out: 'm', type: 'NAND', ins: sk.map((k, i) => (ks[i] ? k : `!${k}`)), role: 'block' });
    gates.push({ out: 'f', type: 'AND', ins: ['e', 'm'], role: 'block' });
    gates.push({ out: 'p', type: 'XOR', ins: ['n4', 'f'], role: 'block' });
    keys.push(...sk);
    key.push(...ks);
    outputs = ['p', 'n5'];
  }
  const locked: Netlist = { name: 'locked chip', inputs, keys, outputs, gates };
  validate(locked);
  return { original, locked, key };
}

/** x (bit i = input x_i) → input bits in netlist order. */
export const inputBitsOf = (x: number): Bit[] => Array.from({ length: INPUTS }, (_, i) => ((x >> i) & 1) as Bit);

export function wireNetlist(n: Netlist, budget: number): WireNetlist {
  return { inputs: [...n.inputs], keys: [...n.keys], outputs: [...n.outputs], gates: n.gates.map((g) => ({ out: g.out, type: g.type, in: [...g.ins] })), budget };
}

/** Does `key` make the locked netlist compute the original on all 32 inputs? */
export function unlocks(s: Secret, key: readonly number[]): boolean {
  const lo = validate(s.locked);
  const oo = validate(s.original);
  for (let x = 0; x < 2 ** INPUTS; x++) {
    const bits = inputBitsOf(x);
    if (evaluate(s.locked, bits, key, lo).join('') !== evaluate(s.original, bits, [], oo).join('')) return false;
  }
  return true;
}

export function createUnlockGame(id: ExerciseId, platform: GamePlatform = webPlatform): StudentGame<UnlockAnswer> {
  const ex = EXERCISES[id];
  if (!ex) throw new TypeError('Unknown construction.');
  const bytes = platform.randomBytes(GAME_BYTES);
  if (!(bytes instanceof Uint8Array) || bytes.length !== GAME_BYTES) throw new Error('Random source returned an invalid byte string.');
  const secret = secretOf(id, bytes);
  const order = validate(secret.locked);
  const keyLength = secret.locked.keys.length;
  const transcript: StudentQuery[] = [];
  let used = 0;
  let closed = false;
  let failure: Error | undefined;
  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error('The oracle failed.');
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error(CLOSED_MESSAGE);
  };
  const parseResult = (raw: unknown): UnlockAnswer => {
    checkOpen();
    const key = typeof raw === 'object' && raw !== null && !Array.isArray(raw) && Object.keys(raw).length === 1 ? (raw as Record<string, unknown>).key : undefined;
    if (!(Array.isArray(key) && key.length === keyLength && key.every((b) => b === 0 || b === 1))) return fail(new TypeError(RETURN_MESSAGE(keyLength)));
    return { key: [...key] as number[] };
  };
  return {
    oracles: Object.freeze({
      netlist: async (argument: unknown) => {
        checkOpen();
        if (!(argument === undefined || (Array.isArray(argument) && argument.length === 0))) return fail(new TypeError(NETLIST_MESSAGE));
        return wireNetlist(secret.locked, ex.budget) as unknown as WireValue;
      },
      query: async (argument: unknown) => {
        checkOpen();
        if (!(typeof argument === 'number' && Number.isInteger(argument) && argument >= 0 && argument < 2 ** INPUTS)) return fail(new TypeError(QUERY_MESSAGE));
        if (used >= ex.budget) return fail(new RangeError(BUDGET_MESSAGE(ex.budget)));
        used++;
        const y = evaluate(secret.locked, inputBitsOf(argument), secret.key, order);
        transcript.push({ method: 'query', input: `x = ${argument}`, output: `[${y.join(', ')}]` });
        return y as unknown as WireValue;
      },
    }),
    parseResult,
    finish: (answer: UnlockAnswer) => {
      const a = parseResult(answer);
      closed = true;
      const won = unlocks(secret, a.key);
      return {
        won,
        title: won ? 'Unlocked: the chip computes its design' : 'Still locked',
        detail: won
          ? `Your key ${a.key.join('')} makes the netlist compute the secret circuit on all 32 inputs, after ${used} of ${ex.budget} queries.${a.key.join('') === secret.key.join('') ? '' : ` It is not the inserted key ${secret.key.join('')}.`}`
          : `Your key ${a.key.join('')} gives a wrong output on at least one input; the inserted key was ${secret.key.join('')}.`,
        queries: transcript.map((q) => ({ ...q })),
        record: { construction: id, queries: used, budget: ex.budget, key: a.key.join(''), inserted: secret.key.join('') },
      };
    },
    dispose: () => {
      closed = true;
    },
  };
}
