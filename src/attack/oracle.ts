/**
 * The activated chip, as the attacker meets it: a function from an input
 * pattern to an output pattern, and nothing else. The correct key is captured in
 * this module's closure and never leaves it (invariant 1).
 *
 * [extension] point: a scan-chain oracle for sequential locking would implement
 * the same `Oracle` interface (load a state, clock once, read the state back).
 * Not built here.
 */
import { evaluate, validate, type Bit, type Netlist } from '../circuit/netlist';

export interface Oracle {
  /** Apply an input pattern to the activated chip and read its outputs. */
  query(x: readonly number[]): Bit[];
  /** How many times query has been called. */
  readonly queries: number;
  /** A label for the page: which chip this is. */
  readonly label: string;
}

/** An honest activated chip: the locked netlist with the correct key loaded. */
export function chipOracle(locked: Netlist, key: readonly number[]): Oracle {
  const k = [...key];
  const order = validate(locked);
  let count = 0;
  return Object.freeze({
    query(x: readonly number[]): Bit[] {
      count++;
      return evaluate(locked, x, k, order);
    },
    get queries() {
      return count;
    },
    label: 'the activated chip',
  });
}

/**
 * A TAMPERED control, clearly labelled on the page: an honest chip whose first
 * output is inverted on every second query. It is not a fixed function of its
 * input, so what it says cannot come from this netlist with any one key.
 */
export function tamperedOracle(locked: Netlist, key: readonly number[]): Oracle {
  const honest = chipOracle(locked, key);
  let count = 0;
  return Object.freeze({
    query(x: readonly number[]): Bit[] {
      count++;
      const y = honest.query(x);
      if (count % 2 === 0) y[0] = (1 - y[0]) as Bit;
      return y;
    },
    get queries() {
      return count;
    },
    label: 'a TAMPERED chip (control): its first output flips on every second query',
  });
}
