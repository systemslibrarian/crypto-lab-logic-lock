/**
 * The circuit the learner built in exhibit 02, shared with exhibits 03 and 04.
 * Changing it bumps `version`, which retires any attack evidence built on an
 * older circuit.
 */
import { C17 } from '../circuit/c17';
import { lock, parsePlacements, type Locked } from '../circuit/lock';
import type { Bit } from '../circuit/netlist';
import { DEFAULT_RNG } from '../rng';

export const DEFAULT_WIRES = 'N1, N3, N11, N16, N19, N23';

export const PRESETS: readonly { id: string; label: string; wires: string; key?: string }[] = [
  { id: 'spread', label: 'Six, spread out', wires: DEFAULT_WIRES },
  { id: 'fanout', label: 'Six on the reconvergent fan-out', wires: 'N3>N10, N3>N11, N11>N16, N11>N19, N16>N22, N16>N23' },
  { id: 'cancel', label: 'Two that cancel on N16', wires: 'N16, N16', key: '11' },
  { id: 'none', label: 'None', wires: '' },
];

/** n bits from the page's cryptographic RNG. */
export function randomBits(n: number): Bit[] {
  return Array.from({ length: n }, () => (DEFAULT_RNG() < 0.5 ? 0 : 1) as Bit);
}

export interface Design {
  readonly wires: string;
  readonly key: Bit[];
  readonly locked: Locked;
  readonly version: number;
}

let version = 0;
let current: Design = build(DEFAULT_WIRES, randomBits(6));
const listeners = new Set<() => void>();

function build(wires: string, key: Bit[]): Design {
  const specs = parsePlacements(C17, wires).map((p, i) => ({ ...p, bit: key[i] }));
  return { wires, key, locked: lock(C17, specs), version: ++version };
}

export const design = (): Design => current;

/** Replace the design (throws a PlacementError on a bad placement, leaving the old one). */
export function setDesign(wires: string, key: Bit[]): Design {
  current = build(wires, key);
  for (const f of listeners) f();
  return current;
}

export function onDesign(f: () => void): void {
  listeners.add(f);
}

/** Parse "0110…": exactly `n` characters, each 0 or 1. */
export function parseBits(text: string, n: number): Bit[] | null {
  const t = text.replace(/\s+/g, '');
  if (t.length !== n || !/^[01]*$/.test(t)) return null;
  return [...t].map((c) => (c === '1' ? 1 : 0) as Bit);
}
