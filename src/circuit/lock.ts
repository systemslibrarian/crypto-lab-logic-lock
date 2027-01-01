/**
 * XOR/XNOR logic locking (EPIC, Roy, Koushanfar and Markov, DATE 2008, §4).
 *
 * A key gate is spliced into a wire. An XOR key gate passes the wire unchanged
 * when its key bit is 0; an XNOR key gate when its key bit is 1. The designer
 * picks the gate type from the key bit, so the locked netlist with the inserted
 * key computes the original function.
 *
 * Placement, stated exactly (brief FACT 5):
 *  - `N11` (a STEM) inserts the key gate between N11's driver and ALL of N11's
 *    readers, including the output pin if N11 is an output;
 *  - `N11>N19` (a BRANCH) inserts it on the one fan-out branch from N11 into
 *    gate N19 only; N11's other readers are untouched.
 * Placements are resolved against the ORIGINAL netlist's wires. Branch key gates
 * sit next to their reader and stem key gates next to the driver, so a stem and a
 * branch on the same net are in series on that branch. Two placements on the same
 * stem are two key gates in series.
 *
 * A key gate spliced into an existing wire cannot close a loop or leave a net
 * unread; the result is validated anyway, and a netlist that fails validation is
 * refused with the reason.
 */
import { baseNet, isInverted, validate, type Gate, type Netlist, NetlistError, type Bit } from './netlist';

export const MAX_KEY_GATES = 8;

export interface Placement {
  readonly net: string;
  /** The reading gate for a branch placement; absent for a stem. */
  readonly branch?: string;
}

export interface KeyGateSpec extends Placement {
  /** The inserted key bit: 0 → XOR key gate, 1 → XNOR key gate. */
  readonly bit: Bit;
}

export interface Locked {
  readonly netlist: Netlist;
  /** The inserted key, K0 first. Lives with the designer and the oracle only. */
  readonly key: Bit[];
  readonly specs: readonly KeyGateSpec[];
}

export class PlacementError extends Error {}

export const placementLabel = (p: Placement): string => (p.branch ? `${p.net}→${p.branch}` : p.net);

/** Every wire a key gate may go on: each net's stem, and each branch of a net read by two or more gates. */
export function wiresOf(base: Netlist): Placement[] {
  const out: Placement[] = [];
  const nets = [...base.inputs, ...base.gates.map((g) => g.out)];
  for (const n of nets) {
    out.push({ net: n });
    const readers = base.gates.filter((g) => g.ins.some((f) => baseNet(f) === n));
    if (readers.length > 1) for (const r of readers) out.push({ net: n, branch: r.out });
  }
  return out;
}

/** Parse "N16, N16, N11>N19" (or N11→N19). Refuses, with the reason, anything that is not a wire of `base`. */
export function parsePlacements(base: Netlist, text: string): Placement[] {
  const items = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (items.length > MAX_KEY_GATES) throw new PlacementError(`${items.length} key gates asked for; this lab allows at most ${MAX_KEY_GATES}, so that every key can be listed.`);
  return items.map((item) => {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\s*(?:>|→|->)\s*([A-Za-z_][A-Za-z0-9_]*))?$/.exec(item);
    if (!m) throw new PlacementError(`“${item}” is not a wire. Write a net (N11) or a branch (N11>N19).`);
    const p: Placement = m[2] ? { net: m[1], branch: m[2] } : { net: m[1] };
    checkPlacement(base, p);
    return p;
  });
}

/** Refuse a placement that is not a wire of the original netlist. */
export function checkPlacement(base: Netlist, p: Placement): void {
  if (base.keys.includes(p.net)) throw new PlacementError(`${p.net} is a key input; key gates go on the design's wires.`);
  const nets = [...base.inputs, ...base.gates.map((g) => g.out)];
  if (!nets.includes(p.net)) throw new PlacementError(`There is no wire ${p.net} in ${base.name}. Its wires are ${nets.join(', ')}.`);
  if (p.branch) {
    const readers = base.gates.filter((g) => g.ins.some((f) => baseNet(f) === p.net)).map((g) => g.out);
    if (!readers.includes(p.branch)) {
      throw new PlacementError(
        readers.length ? `${p.net} has no branch into ${p.branch}: it fans out to ${readers.join(' and ')}.` : `${p.net} feeds no gate, only an output pin; lock its stem instead.`,
      );
    }
  }
}

/**
 * Insert one key gate per spec. Key input i is named K{i} and belongs to spec i.
 * Returns the locked netlist and the inserted key.
 */
export function lock(base: Netlist, specs: readonly KeyGateSpec[], max = MAX_KEY_GATES): Locked {
  if (specs.length > max) throw new PlacementError(`At most ${max} key gates.`);
  specs.forEach((s) => checkPlacement(base, s));
  let gates: Gate[] = base.gates.map((g) => ({ ...g, ins: [...g.ins] }));
  let outputs = [...base.outputs];
  const keys = specs.map((_, i) => `K${i}`);
  const keyGate = (i: number, from: string): Gate => ({
    out: `${from.replace(/^!/, '')}_k${i}`,
    type: specs[i].bit === 0 ? 'XOR' : 'XNOR',
    ins: [from, keys[i]],
    role: 'key',
  });
  const order = specs.map((s, i) => ({ s, i })).sort((a, b) => Number(!a.s.branch) - Number(!b.s.branch));
  for (const { s, i } of order) {
    if (s.branch) {
      // The reader currently reads the original net, or the last branch key gate on it.
      const reader = gates.find((g) => g.out === s.branch)!;
      const at = reader.ins.findIndex((f) => chainOrigin(gates, baseNet(f)) === s.net);
      if (at < 0) throw new PlacementError(`${placementLabel(s)} could not be resolved.`);
      const kg = keyGate(i, baseNet(reader.ins[at]));
      gates.push(kg);
      const inv = isInverted(reader.ins[at]);
      gates = gates.map((g) => (g === reader ? { ...g, ins: g.ins.map((f, j) => (j === at ? (inv ? `!${kg.out}` : kg.out) : f)) } : g));
    } else {
      const kg = keyGate(i, s.net);
      const name = uniqueName(gates, kg.out);
      const gate = { ...kg, out: name };
      gates = gates.map((g) => ({ ...g, ins: g.ins.map((f) => (baseNet(f) === s.net ? (isInverted(f) ? `!${name}` : name) : f)) }));
      gates.push(gate);
      outputs = outputs.map((o) => (o === s.net ? name : o));
    }
  }
  const netlist: Netlist = { name: `${base.name} locked with ${specs.length} key gate${specs.length === 1 ? '' : 's'}`, inputs: base.inputs, keys, outputs, gates };
  try {
    validate(netlist);
  } catch (e) {
    throw new PlacementError(`Refused: ${(e as NetlistError).message}`);
  }
  return { netlist, key: specs.map((s) => s.bit), specs };
}

function uniqueName(gates: readonly Gate[], want: string): string {
  let name = want;
  for (let n = 2; gates.some((g) => g.out === name); n++) name = `${want}_${n}`;
  return name;
}

/** Follow key gates back to the design net they lock. */
function chainOrigin(gates: readonly Gate[], net: string): string {
  let cur = net;
  for (;;) {
    const g = gates.find((x) => x.out === cur);
    if (!g || g.role !== 'key') return cur;
    cur = baseNet(g.ins[0]);
  }
}
