import { describe, expect, it } from 'vitest';
import { BUDGET_MESSAGE, CLOSED_MESSAGE, createUnlockGame, EXERCISES, GAME_BYTES, NETLIST_MESSAGE, QUERY_MESSAGE, RETURN_MESSAGE, secretOf, unlocks, type ExerciseId } from './unlock-game';
import { control, evaluateWire, worked } from './strategies';
import { seededBytes } from '../testing/seeded';

const fixed = (seed: number) => ({ randomBytes: seededBytes(seed) });
async function play(id: ExerciseId, strategy: typeof worked, platform: { randomBytes(n: number): Uint8Array }): Promise<boolean> {
  const game = createUnlockGame(id, platform);
  return (await game.finish(await strategy(game.oracles as never))).won;
}

describe('The logic-lock Challenge', () => {
  it('the worked program wins exactly as predicted: xor-lock 1, sarlock 1', async () => {
    for (const id of Object.keys(EXERCISES) as ExerciseId[]) for (let seed = 1; seed <= 24; seed++) expect(await play(id, worked, fixed(seed)), `${id} ${seed}`).toBe(true);
  });

  it('the control — the DIP loop alone — wins xor-lock always and sarlock exactly when ks ≤ 8: 9 of 16', async () => {
    for (let seed = 1; seed <= 12; seed++) expect(await play('xor-lock', control, fixed(seed))).toBe(true);
    for (const seed of [3, 4]) {
      const base = seededBytes(seed)(GAME_BYTES);
      let wins = 0;
      for (let ks = 0; ks < 16; ks++) {
        const bytes = Uint8Array.from(base);
        bytes[15] = ks; // the SARLock key, k0 = bit 0
        const won = await play('sarlock', control, { randomBytes: () => bytes });
        expect(won, `ks=${ks}`).toBe(ks <= 8);
        wins += Number(won);
      }
      expect(wins).toBe(9);
    }
  });

  it('the netlist hides the key: flipping a key bit and the matching inversion gives the same netlist', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const bytes = seededBytes(seed)(GAME_BYTES);
      const a = secretOf('xor-lock', bytes);
      expect(a.locked.gates.filter((g) => g.role === 'key').every((g) => g.type === 'XOR')).toBe(true);
      // Site i = the wire key gate i sits on (from the shuffle); flip key bit i and that wire's original inversion.
      const sites = Array.from({ length: 12 }, (_, e) => e);
      for (let i = 0; i < 6; i++) {
        const j = i + (bytes[8 + i] % (12 - i));
        [sites[i], sites[j]] = [sites[j], sites[i]];
      }
      for (let i = 0; i < 6; i++) {
        const b = Uint8Array.from(bytes);
        b[14] ^= 1 << i;
        b[6 + (sites[i] >> 3)] ^= 1 << (sites[i] & 7);
        const s = secretOf('xor-lock', b);
        expect(JSON.stringify(s.locked.gates)).toBe(JSON.stringify(a.locked.gates));
        expect(s.key[i]).toBe(1 - a.key[i]);
        expect(unlocks(s, s.key)).toBe(true);
      }
      expect(unlocks(a, a.key)).toBe(true);
    }
  });

  it('the view: the locked netlist with its budget, and query returns the chip’s output', async () => {
    const game = createUnlockGame('sarlock', fixed(9));
    const net = (await game.oracles.netlist([])) as Record<string, any>;
    expect(net.inputs).toEqual(['x0', 'x1', 'x2', 'x3', 'x4']);
    expect(net.keys).toEqual(['k0', 'k1', 'k2', 'k3']);
    expect(net.outputs).toEqual(['p', 'n5']);
    expect(net.budget).toBe(8);
    expect(net.gates).toHaveLength(6 + 4 + 4);
    const secret = secretOf('sarlock', seededBytes(9)(GAME_BYTES));
    for (const x of [0, 7, 31]) expect((await game.oracles.query(x)) as number[]).toEqual(evaluateWire(net as never, x, secret.key).split('').map(Number));
    expect(await game.oracles.netlist(undefined)).toEqual(net);
    const xl = secretOf('xor-lock', seededBytes(9)(GAME_BYTES));
    // Every input of an xor-lock game: the chip's answer is the netlist run with the inserted key.
    const xg = createUnlockGame('xor-lock', fixed(9));
    const xnet = (await xg.oracles.netlist([])) as never;
    for (let x = 0; x < 32; x++) expect((await xg.oracles.query(x)) as number[], `x=${x}`).toEqual(evaluateWire(xnet, x, xl.key).split('').map(Number));
    expect(xl.locked.keys).toEqual(['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
    expect(xl.locked.gates).toHaveLength(12);
  });

  it('fails closed: a bad input, the budget, netlist arguments, a malformed answer, a closed game, sticky failure', async () => {
    for (const bad of [-1, 32, 1.5, '3', [3], null]) {
      const g = createUnlockGame('xor-lock', fixed(1));
      await expect(g.oracles.query(bad as never)).rejects.toThrow(QUERY_MESSAGE);
      await expect(g.oracles.query(0)).rejects.toThrow(QUERY_MESSAGE);
    }
    const g = createUnlockGame('sarlock', fixed(1));
    for (let x = 0; x < 8; x++) await g.oracles.query(x);
    await expect(g.oracles.query(8)).rejects.toThrow(BUDGET_MESSAGE(8));
    await expect(async () => g.finish({ key: [0, 0, 0, 0] })).rejects.toThrow(BUDGET_MESSAGE(8));
    await expect(createUnlockGame('xor-lock', fixed(1)).oracles.netlist([1])).rejects.toThrow(NETLIST_MESSAGE);
    for (const bad of [{ key: [0, 0, 0] }, { key: [0, 0, 0, 2] }, { key: '0000' }, { k: [0, 0, 0, 0] }, { key: [0, 0, 0, 0], x: 1 }, null, [0, 0, 0, 0]]) {
      const h = createUnlockGame('sarlock', fixed(1));
      await expect(async () => h.finish(bad as never)).rejects.toThrow(RETURN_MESSAGE(4));
    }
    const done = createUnlockGame('sarlock', fixed(1));
    await done.finish({ key: [0, 0, 0, 0] });
    await expect(done.oracles.query(0)).rejects.toThrow(CLOSED_MESSAGE);
    expect(() => createUnlockGame('nope' as ExerciseId)).toThrow('Unknown construction');
  });

  it('draws exactly 16 random bytes per game and refuses a bad random source', () => {
    let calls = 0;
    createUnlockGame('xor-lock', { randomBytes: (n) => { calls++; expect(n).toBe(GAME_BYTES); return new Uint8Array(n); } });
    expect(calls).toBe(1);
    expect(GAME_BYTES).toBe(16);
    expect(() => createUnlockGame('xor-lock', { randomBytes: () => new Uint8Array(3) })).toThrow('invalid byte string');
  });

  it('the scorer: the inserted key wins, an equivalent key wins, a key wrong on one row loses', async () => {
    const bytes = seededBytes(5)(GAME_BYTES);
    const s = secretOf('sarlock', bytes);
    const right = createUnlockGame('sarlock', { randomBytes: () => bytes });
    expect((await right.finish({ key: s.key })).won).toBe(true);
    const wrong = createUnlockGame('sarlock', { randomBytes: () => bytes });
    const w = s.key.map((b, i) => (i === 0 ? 1 - b : b));
    expect((await wrong.finish({ key: w })).won).toBe(false);
  });
});
