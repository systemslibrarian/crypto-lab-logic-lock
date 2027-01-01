/**
 * Combinational netlists: parsing, validation and evaluation.
 *
 * A netlist is a list of gates over named nets. A fan-in may be written `!net`
 * for an inverted input (synthesis pushes inverters into the gate that reads
 * them; the Challenge's circuits use this). Inputs, key inputs and gate outputs
 * are the only drivers; every net has exactly one driver.
 *
 * Bit conventions, used everywhere in this lab:
 *  - an input pattern is an array of 0/1 in `inputs` order; as a row number the
 *    FIRST input is the most significant bit (for c17, N1 N2 N3 N6 N7 → row 0…31);
 *  - a key is an array of 0/1 in `keys` order (K0, K1, …);
 *  - an output pattern is an array of 0/1 in `outputs` order (for c17, N22 N23).
 */

export type GateType = 'NAND' | 'AND' | 'OR' | 'NOR' | 'XOR' | 'XNOR' | 'NOT' | 'BUF';
export const GATE_TYPES: readonly GateType[] = ['NAND', 'AND', 'OR', 'NOR', 'XOR', 'XNOR', 'NOT', 'BUF'];

export type Bit = 0 | 1;

export interface Gate {
  readonly out: string;
  readonly type: GateType;
  readonly ins: readonly string[];
  /** Where the gate came from: the design, a key gate, or a countermeasure block. */
  readonly role?: 'design' | 'key' | 'block';
}

export interface Netlist {
  readonly name: string;
  readonly inputs: readonly string[];
  readonly keys: readonly string[];
  readonly outputs: readonly string[];
  readonly gates: readonly Gate[];
}

export class NetlistError extends Error {}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The net a fan-in reads, without its inversion mark. */
export const baseNet = (fanin: string): string => (fanin.startsWith('!') ? fanin.slice(1) : fanin);
export const isInverted = (fanin: string): boolean => fanin.startsWith('!');

/** One gate's Boolean function on already-resolved input bits. */
export function gateFn(type: GateType, v: readonly Bit[]): Bit {
  switch (type) {
    case 'AND':
      return v.every((b) => b === 1) ? 1 : 0;
    case 'NAND':
      return v.every((b) => b === 1) ? 0 : 1;
    case 'OR':
      return v.some((b) => b === 1) ? 1 : 0;
    case 'NOR':
      return v.some((b) => b === 1) ? 0 : 1;
    case 'XOR':
      return (v.reduce<number>((a, b) => a ^ b, 0) & 1) as Bit;
    case 'XNOR':
      return (1 - (v.reduce<number>((a, b) => a ^ b, 0) & 1)) as Bit;
    case 'NOT':
      return (1 - v[0]) as Bit;
    case 'BUF':
      return v[0];
  }
}

const ARITY: Readonly<Record<GateType, [number, number]>> = {
  NAND: [2, 8], AND: [2, 8], OR: [2, 8], NOR: [2, 8], XOR: [2, 2], XNOR: [2, 2], NOT: [1, 1], BUF: [1, 1],
};

/**
 * Check a netlist and return its gates in an order where every gate follows its
 * fan-ins. Fails closed, with the reason, on: a bad name, a net driven twice, a
 * fan-in nobody drives, a combinational cycle, a dangling net (driven but read by
 * nothing and not an output), an unused input or key, an undriven output.
 */
export function validate(net: Netlist): Gate[] {
  const drivers = new Map<string, string>();
  const drive = (name: string, by: string): void => {
    if (!NAME.test(name)) throw new NetlistError(`“${name}” is not a net name.`);
    if (drivers.has(name)) throw new NetlistError(`Net ${name} is driven twice (${drivers.get(name)} and ${by}).`);
    drivers.set(name, by);
  };
  for (const i of net.inputs) drive(i, 'an input');
  for (const k of net.keys) drive(k, 'a key input');
  for (const g of net.gates) {
    const [lo, hi] = ARITY[g.type] ?? [0, -1];
    if (g.ins.length < lo || g.ins.length > hi) throw new NetlistError(`Gate ${g.out} (${g.type}) has ${g.ins.length} inputs.`);
    drive(g.out, `gate ${g.out}`);
  }
  const readers = new Map<string, number>();
  for (const g of net.gates) {
    for (const f of g.ins) {
      const b = baseNet(f);
      if (!drivers.has(b)) throw new NetlistError(`Gate ${g.out} reads ${b}, which nothing drives.`);
      readers.set(b, (readers.get(b) ?? 0) + 1);
    }
  }
  for (const o of net.outputs) {
    if (!drivers.has(o)) throw new NetlistError(`Output ${o} is not driven.`);
    readers.set(o, (readers.get(o) ?? 0) + 1);
  }
  for (const name of drivers.keys()) {
    if (!readers.has(name)) throw new NetlistError(`Net ${name} is dangling: nothing reads it and it is not an output.`);
  }
  // Kahn's algorithm: a gate is ready once every gate-driven fan-in is placed.
  const placed = new Set<string>([...net.inputs, ...net.keys]);
  const order: Gate[] = [];
  let progress = true;
  while (order.length < net.gates.length && progress) {
    progress = false;
    for (const g of net.gates) {
      if (placed.has(g.out)) continue;
      if (g.ins.every((f) => placed.has(baseNet(f)))) {
        placed.add(g.out);
        order.push(g);
        progress = true;
      }
    }
  }
  if (order.length < net.gates.length) {
    const stuck = net.gates.filter((g) => !placed.has(g.out)).map((g) => g.out);
    throw new NetlistError(`Combinational cycle through ${stuck.join(', ')}.`);
  }
  return order;
}

/** Every net's value for one input pattern and one key. */
export function evaluateNets(net: Netlist, x: readonly number[], k: readonly number[], order: readonly Gate[] = validate(net)): Map<string, Bit> {
  if (x.length !== net.inputs.length) throw new NetlistError(`Expected ${net.inputs.length} input bits, got ${x.length}.`);
  if (k.length !== net.keys.length) throw new NetlistError(`Expected ${net.keys.length} key bits, got ${k.length}.`);
  const v = new Map<string, Bit>();
  net.inputs.forEach((n, i) => v.set(n, (x[i] & 1) as Bit));
  net.keys.forEach((n, i) => v.set(n, (k[i] & 1) as Bit));
  for (const g of order) {
    const bits = g.ins.map((f) => {
      const b = v.get(baseNet(f))!;
      return (isInverted(f) ? 1 - b : b) as Bit;
    });
    v.set(g.out, gateFn(g.type, bits));
  }
  return v;
}

/** The output pattern for one input pattern and one key. */
export function evaluate(net: Netlist, x: readonly number[], k: readonly number[], order?: readonly Gate[]): Bit[] {
  const v = evaluateNets(net, x, k, order);
  return net.outputs.map((o) => v.get(o)!);
}

/** Row number → input bits, first input most significant. */
export function rowBits(row: number, width: number): Bit[] {
  return Array.from({ length: width }, (_, i) => ((row >> (width - 1 - i)) & 1) as Bit);
}
export const bitsRow = (bits: readonly number[]): number => bits.reduce((a, b) => (a << 1) | (b & 1), 0);

/** Key index → key bits, K0 first (K0 is the most significant bit of the index). */
export const keyBits = rowBits;
export const keyIndex = bitsRow;
export const bitString = (bits: readonly number[]): string => bits.join('');

/** The whole truth table: for each row, the outputs concatenated (e.g. "01"). */
export function truthTable(net: Netlist, k: readonly number[]): string[] {
  const order = validate(net);
  return Array.from({ length: 2 ** net.inputs.length }, (_, r) => evaluate(net, rowBits(r, net.inputs.length), k, order).join(''));
}

/**
 * Parse the ISCAS .bench format: INPUT(a), OUTPUT(y), KEYINPUT(k) and
 * `y = NAND(a, b)` lines; `#` starts a comment. Strict: anything else is refused.
 */
export function parseBench(name: string, text: string): Netlist {
  const inputs: string[] = [];
  const keys: string[] = [];
  const outputs: string[] = [];
  const gates: Gate[] = [];
  text.split('\n').forEach((raw, lineNo) => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    let m = /^(INPUT|OUTPUT|KEYINPUT)\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)$/.exec(line);
    if (m) {
      (m[1] === 'INPUT' ? inputs : m[1] === 'OUTPUT' ? outputs : keys).push(m[2]);
      return;
    }
    m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([A-Z]+)\(\s*([^)]*)\)$/.exec(line);
    if (!m || !(GATE_TYPES as readonly string[]).includes(m[2])) throw new NetlistError(`Line ${lineNo + 1} is not a .bench line: “${line}”.`);
    gates.push({ out: m[1], type: m[2] as GateType, ins: m[3].split(',').map((s) => s.trim()), role: 'design' });
  });
  const net: Netlist = { name, inputs, keys, outputs, gates };
  validate(net);
  return net;
}

/** Print a netlist in .bench form (key inputs as KEYINPUT lines). */
export function toBench(net: Netlist): string {
  return [
    ...net.inputs.map((i) => `INPUT(${i})`),
    ...net.keys.map((k) => `KEYINPUT(${k})`),
    ...net.outputs.map((o) => `OUTPUT(${o})`),
    ...net.gates.map((g) => `${g.out} = ${g.type}(${g.ins.join(', ')})`),
  ].join('\n');
}
