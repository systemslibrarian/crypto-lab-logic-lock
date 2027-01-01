/**
 * The worked program and the control, written once in TypeScript so the unit
 * tests and the shared fixtures run exactly what python/solutions/*.py do. They
 * carry their own netlist evaluator, as a student's program must.
 */
type WireGate = { out: string; type: string; in: string[] };
type WireNet = { inputs: string[]; keys: string[]; outputs: string[]; gates: WireGate[]; budget: number };
type Oracle = { netlist(): Promise<unknown> | unknown; query(x: number): Promise<unknown> | unknown };

const FN: Record<string, (a: number[]) => number> = {
  AND: (a) => Number(a.every(Boolean)),
  OR: (a) => Number(a.some(Boolean)),
  NAND: (a) => Number(!a.every(Boolean)),
  NOR: (a) => Number(!a.some(Boolean)),
  XOR: (a) => a.reduce((s, b) => s ^ b, 0),
  XNOR: (a) => 1 ^ a.reduce((s, b) => s ^ b, 0),
};

export function evaluateWire(net: WireNet, x: number, key: readonly number[]): string {
  const v = new Map<string, number>();
  net.inputs.forEach((n, i) => v.set(n, (x >> i) & 1));
  net.keys.forEach((n, i) => v.set(n, key[i]));
  for (const g of net.gates) v.set(g.out, FN[g.type](g.in.map((f) => (f.startsWith('!') ? 1 - v.get(f.slice(1))! : v.get(f)!))));
  return net.outputs.map((o) => v.get(o)).join('');
}

function tables(net: WireNet): { keys: number[][]; rows: string[][] } {
  const L = net.keys.length;
  const keys = Array.from({ length: 2 ** L }, (_, i) => Array.from({ length: L }, (_, j) => (i >> j) & 1));
  return { keys, rows: keys.map((k) => Array.from({ length: 32 }, (_, x) => evaluateWire(net, x, k))) };
}

/** The DIP loop with enumeration: query an input two remaining keys disagree on; keep the keys that match. */
async function dipLoop(oracle: Oracle, rows: string[][], budget: number): Promise<number[]> {
  let live = rows.map((_, i) => i);
  for (let used = 0; used < budget; used++) {
    const x = Array.from({ length: 32 }, (_, i) => i).find((i) => new Set(live.map((k) => rows[k][i])).size > 1);
    if (x === undefined) break;
    const y = ((await oracle.query(x)) as number[]).join('');
    live = live.filter((k) => rows[k][x] === y);
  }
  return live;
}

/** Worked: the DIP loop; if keys of different behaviour remain, the one nearest all the others. */
export async function worked(oracle: Oracle): Promise<{ key: number[] }> {
  const net = (await oracle.netlist()) as WireNet;
  const { keys, rows } = tables(net);
  const live = await dipLoop(oracle, rows, net.budget);
  const dist = (a: number, b: number): number => rows[a].filter((r, x) => r !== rows[b][x]).length;
  const best = live.reduce((b, k) => (live.reduce((s, o) => s + dist(k, o), 0) < live.reduce((s, o) => s + dist(b, o), 0) ? k : b), live[0]);
  return { key: keys[best] };
}

/** Control: the DIP loop alone, then the lowest-numbered remaining key. */
export async function control(oracle: Oracle): Promise<{ key: number[] }> {
  const net = (await oracle.netlist()) as WireNet;
  const { keys, rows } = tables(net);
  return { key: keys[(await dipLoop(oracle, rows, net.budget))[0]] };
}
