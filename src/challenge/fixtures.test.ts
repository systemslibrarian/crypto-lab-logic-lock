/**
 * Shared browser/Python fixtures: games the page played, with the 16 random bytes,
 * the locked netlist the page built from them, the designer's key, and for the
 * worked program and the control every query, every answer, the key returned and
 * whether it won. The Python kit rebuilds each netlist from the bytes and must get
 * the same one, and replays the answers through its own programs.
 * Regenerate with WRITE_FIXTURES=1 npx vitest run src/challenge/fixtures.test.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createUnlockGame, EXERCISES, GAME_BYTES, secretOf, wireNetlist, type ExerciseId } from './unlock-game';
import { control, worked } from './strategies';

const FILE = resolve('python/fixtures/cases.json');
const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

async function record(id: ExerciseId, strategy: typeof worked, bytes: Uint8Array) {
  const game = createUnlockGame(id, { randomBytes: () => bytes });
  const queries: { x: number; y: number[] }[] = [];
  const oracle = {
    netlist: () => game.oracles.netlist([]),
    query: async (x: number) => {
      const y = (await game.oracles.query(x)) as unknown as number[];
      queries.push({ x, y });
      return y;
    },
  };
  const answer = await strategy(oracle);
  return { queries, key: answer.key, won: (await game.finish(answer)).won };
}

type Case = { exercise: ExerciseId; bytes: string; netlist: unknown; inserted: number[]; worked: { queries: { x: number; y: number[] }[]; key: number[]; won: boolean }; control: { queries: { x: number; y: number[] }[]; key: number[]; won: boolean } };

describe('shared browser/Python fixtures', () => {
  it('cases.json: games the page played, the netlist built from their bytes, each program’s queries, key and outcome', async () => {
    if (process.env.WRITE_FIXTURES) {
      const cases: Case[] = [];
      for (const id of Object.keys(EXERCISES) as ExerciseId[]) {
        for (const s of [1, 2, 3]) {
          const bytes = Uint8Array.from({ length: GAME_BYTES }, (_, i) => (s * 101 + i * 29 + id.length * 7) & 255);
          const secret = secretOf(id, bytes);
          cases.push({ exercise: id, bytes: hex(bytes), netlist: wireNetlist(secret.locked, EXERCISES[id].budget), inserted: secret.key, worked: await record(id, worked, bytes), control: await record(id, control, bytes) });
        }
      }
      writeFileSync(FILE, `${JSON.stringify({ cases }, null, 1)}\n`);
    }
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as { cases: Case[] };
    expect(data.cases).toHaveLength(6);
    for (const c of data.cases) {
      const bytes = Uint8Array.from(c.bytes.match(/../g)!.map((h) => parseInt(h, 16)));
      const secret = secretOf(c.exercise, bytes);
      expect(wireNetlist(secret.locked, EXERCISES[c.exercise].budget)).toEqual(c.netlist);
      expect(secret.key).toEqual(c.inserted);
      // Replaying the recorded answers through the same programs gives the recorded keys.
      for (const [name, strategy] of [['worked', worked], ['control', control]] as const) {
        let i = 0;
        const replay = { netlist: () => c.netlist, query: (x: number) => { expect(x).toBe(c[name].queries[i].x); return c[name].queries[i++].y; } };
        expect((await strategy(replay)).key, `${c.exercise} ${name}`).toEqual(c[name].key);
      }
      expect(c.worked.won).toBe(true);
    }
  });
});
