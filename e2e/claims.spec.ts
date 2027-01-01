import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { boot } from './gate';

/**
 * The claims suite (§4.1b): what the page SAYS, re-derived here by separate code.
 * Every exhibit publishes its evidence as JSON, including the locked netlist in
 * .bench form. This file parses that netlist with its own parser, evaluates it
 * with its own gate functions, and compares against c17's truth table typed in
 * from the brief (acceptance check A) — never against the page's own numbers.
 */
const KAT_A = '0001000100010000111111111111000000010001101110101111111111111010';
const c17 = (row: number): string => KAT_A.slice(2 * row, 2 * row + 2);

type Bench = { inputs: string[]; keys: string[]; outputs: string[]; gates: { out: string; type: string; ins: string[] }[] };
function parse(text: string): Bench {
  const b: Bench = { inputs: [], keys: [], outputs: [], gates: [] };
  for (const line of text.split('\n')) {
    let m = /^(INPUT|KEYINPUT|OUTPUT)\((\w+)\)$/.exec(line.trim());
    if (m) (m[1] === 'INPUT' ? b.inputs : m[1] === 'KEYINPUT' ? b.keys : b.outputs).push(m[2]);
    else if ((m = /^(\w+) = (\w+)\((.*)\)$/.exec(line.trim()))) b.gates.push({ out: m[1], type: m[2], ins: m[3].split(',').map((x) => x.trim()) });
  }
  return b;
}
const F: Record<string, (v: number[]) => number> = {
  AND: (v) => Number(v.every(Boolean)), NAND: (v) => Number(!v.every(Boolean)), OR: (v) => Number(v.some(Boolean)), NOR: (v) => Number(!v.some(Boolean)),
  XOR: (v) => v.reduce((a, b) => a ^ b, 0), XNOR: (v) => 1 ^ v.reduce((a, b) => a ^ b, 0), BUF: (v) => v[0], NOT: (v) => 1 - v[0],
};
/** Evaluate in repeated passes, so gate order in the listing does not matter. Row: first input most significant. */
function run(b: Bench, row: number, key: string): string {
  const v = new Map<string, number>();
  b.inputs.forEach((n, i) => v.set(n, (row >> (b.inputs.length - 1 - i)) & 1));
  b.keys.forEach((n, i) => v.set(n, Number(key[i])));
  for (let pass = 0; pass < b.gates.length + 1; pass++) {
    for (const g of b.gates) {
      const ins = g.ins.map((f) => (f.startsWith('!') ? (v.has(f.slice(1)) ? 1 - v.get(f.slice(1))! : undefined) : v.get(f)));
      if (ins.every((x) => x !== undefined)) v.set(g.out, F[g.type](ins as number[]));
    }
  }
  return b.outputs.map((o) => v.get(o)).join('');
}
const unlocks = (b: Bench, key: string): boolean => Array.from({ length: 32 }, (_, r) => run(b, r, key) === c17(r)).every(Boolean);
const keyOf = (i: number, n: number): string => i.toString(2).padStart(n, '0');

async function raw<T>(page: Page, id: string): Promise<T> {
  return JSON.parse((await page.locator(`#${id} pre`).textContent()) ?? 'null') as T;
}
async function openTab(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}
async function lockWith(page: Page, wires: string, key: string): Promise<void> {
  await openTab(page, /c17 and its key gates/);
  await page.locator('#lk-wires').fill(wires);
  await page.locator('#lk-key').fill(key);
  await page.locator('#lk-run').click();
}

test.describe('displayed claims', () => {
  test('c17 and its key gates: the inserted key computes c17 on all 32 rows, and the trial key’s wrong rows match the test’s own evaluation', async ({ page }) => {
    await boot(page, 'dark');
    expect(createHash('sha256').update(KAT_A).digest('hex')).toBe('d3346ea82ad81111239f6c090ebe06e8687c1d61a6fadb909034a390923d3b5c');
    type Data = { placements: { net: string; branch: string | null; type: string }[]; insertedKey: string; trialKey: string; lockedBench: string; rows: { row: number; original: string; inserted: string; tried: string; differs: boolean }[] };
    for (const [wires, key] of [['N1, N3, N11, N16, N19, N23', '011010'], ['N3>N10, N3>N11, N11>N16, N11>N19, N16>N22, N16>N23', '101100'], ['N16, N16', '11']]) {
      await lockWith(page, wires, key);
      await expect(page.locator('#lk-out .verdict[data-verdict="locked"]')).toBeVisible();
      await expect.poll(async () => (await raw<Data>(page, 'lk-raw')).insertedKey).toBe(key);
      const d = await raw<Data>(page, 'lk-raw');
      const b = parse(d.lockedBench);
      expect(b.keys).toHaveLength(key.length);
      // XOR for a 0, XNOR for a 1, as the page's table says.
      expect(d.placements.map((p) => p.type)).toEqual([...key].map((c) => (c === '1' ? 'XNOR' : 'XOR')));
      expect(unlocks(b, key)).toBe(true);
      let differ = 0;
      for (let r = 0; r < 32; r++) {
        expect(d.rows[r].original).toBe(c17(r));
        expect(d.rows[r].tried).toBe(run(b, r, d.trialKey));
        differ += Number(run(b, r, d.trialKey) !== c17(r));
      }
      await expect(page.locator('#lk-differ')).toHaveAttribute('data-differ', String(differ));
      await expect(page.locator('#lk-table tr[data-differs="true"]')).toHaveCount(differ);
    }
    // FAIL-CLOSED: each refusal names its cause.
    for (const [wires, key, cause] of [['N11>N22', '0', 'N11 has no branch into N22'], ['N5', '0', 'There is no wire N5'], ['N1,N2,N3,N6,N7,N10,N11,N16,N19', '000000000', 'at most 8'], ['N1, N2', '0', 'need exactly 2 bits']]) {
      await lockWith(page, wires, key);
      await expect(page.locator('#lk-out .verdict[data-verdict="refused"]')).toContainText(cause);
    }
    await lockWith(page, '', '');
    await expect(page.locator('#lk-out .verdict[data-verdict="nothing"]')).toContainText('nothing to attack');
  });

  test('the SAT attack: every DIP re-derived — its two keys disagree on it, the chip answers as c17, and the keys left match the test’s own count', async ({ page }) => {
    await boot(page, 'dark');
    await lockWith(page, 'N1, N3, N11, N16, N19, N23', '011010');
    await openTab(page, /The SAT attack/);
    type Data = { lockedBench: string; status: string; key: string | null; steps: { iteration: number; dip: string; dipRow: number; k1: string; k2: string; y1: string; y2: string; oracle: string; keysBefore: number; keysAfter: number }[]; remaining: string[] };
    await page.locator('#at-step').click();
    await expect(page.locator('#at-steps tbody tr')).toHaveCount(1);
    await page.locator('#at-run').click();
    await expect(page.locator('#at-out .verdict[data-verdict="done"]')).toBeVisible();
    const d = await raw<Data>(page, 'at-raw');
    const b = parse(d.lockedBench);
    let live = Array.from({ length: 64 }, (_, i) => keyOf(i, 6));
    for (const s of d.steps) {
      expect(parseInt(s.dip, 2)).toBe(s.dipRow);
      expect(run(b, s.dipRow, s.k1)).toBe(s.y1);
      expect(run(b, s.dipRow, s.k2)).toBe(s.y2);
      expect(s.y1).not.toBe(s.y2);
      expect(s.oracle).toBe(c17(s.dipRow));
      expect(s.keysBefore).toBe(live.length);
      live = live.filter((k) => run(b, s.dipRow, k) === s.oracle);
      expect(s.keysAfter).toBe(live.length);
    }
    expect(new Set(d.steps.map((s) => s.dipRow)).size).toBe(d.steps.length);
    expect(d.remaining).toEqual(live);
    expect(live.every((k) => unlocks(b, k))).toBe(true);
    expect(unlocks(b, d.key!)).toBe(true);
    await expect(page.locator('#at-space')).toHaveAttribute('aria-label', new RegExp(`${live.length} still consistent`));
    await expect(page.locator('#at-space .ks-live')).toHaveCount(live.length);
  });

  test('fail-closed: a tampered chip gives UNSAT and no key; a small budget gives “not finished” and no key', async ({ page }) => {
    await boot(page, 'dark');
    await lockWith(page, 'N1, N3, N11, N16, N19, N23', '011010');
    await openTab(page, /The SAT attack/);
    await page.locator('#at-oracle').selectOption('tampered');
    await page.locator('#at-run').click();
    const v = page.locator('#at-out .verdict[data-verdict="inconsistent"]');
    await expect(v).toContainText('UNSAT');
    await expect(v).toContainText('not a fixed function');
    expect((await raw<{ key: string | null }>(page, 'at-raw')).key).toBeNull();
    await page.locator('#at-oracle').selectOption('honest');
    await page.locator('#at-budget').selectOption('2');
    await page.locator('#at-run').click();
    await expect(page.locator('#at-out .verdict[data-verdict="budget"]')).toContainText('NOT FINISHED WITHIN THE BUDGET');
    expect((await raw<{ key: string | null; iterations: number }>(page, 'at-raw'))).toMatchObject({ key: null, iterations: 2 });
  });

  test('review L2: every attack status has its own label, announced once — in progress, finished, inconsistent, inconclusive, nothing', async ({ page }) => {
    const LABELS: Record<string, string> = {
      running: 'In progress',
      done: 'Finished: a functionally equivalent key',
      inconsistent: 'Inconsistent: no key fits every answer',
      budget: 'Inconclusive: the budget ran out',
      nothing: 'Nothing to attack',
    };
    // Exactly one status verdict in the region, announced (role=status inside aria-live), opening with its own label and no other.
    const only = async (region: string, status: string): Promise<void> => {
      const out = page.locator(region);
      await expect(out.locator('[data-status]')).toHaveCount(1);
      const v = out.locator(`[data-status="${status}"]`);
      await expect(v).toHaveAttribute('role', 'status');
      await expect(v.locator('.status-label')).toHaveText(LABELS[status]);
      const text = (await v.textContent()) ?? '';
      for (const [k, l] of Object.entries(LABELS)) if (k !== status) expect(text).not.toContain(l);
    };
    await boot(page, 'dark');
    await lockWith(page, 'N1, N3, N11, N16, N19, N23', '011010');
    await openTab(page, /The SAT attack/);
    await expect(page.locator('#at-out')).toHaveAttribute('aria-live', 'polite');
    await only('#at-out', 'running');
    await page.locator('#at-step').click();
    await only('#at-out', 'running');
    await page.locator('#at-run').click();
    await only('#at-out', 'done');
    await expect(page.locator('#at-out [data-status="done"]')).toContainText('It matches the modelled function; it need not be the inserted key.');
    await page.locator('#at-oracle').selectOption('tampered');
    await page.locator('#at-run').click();
    await only('#at-out', 'inconsistent');
    await page.locator('#at-oracle').selectOption('honest');
    await page.locator('#at-budget').selectOption('2');
    await page.locator('#at-run').click();
    await only('#at-out', 'budget');
    await expect(page.locator('#at-out [data-status="budget"]')).toContainText('not evidence that the lock is safe');
    expect((await raw<{ key: string | null }>(page, 'at-raw')).key).toBeNull();
    // The recovered-key exhibit uses the same labels for the runs that give no key.
    await openTab(page, /The recovered key/);
    await page.locator('#rc-oracle').selectOption('tampered');
    await only('#rc-out', 'inconsistent');
    // Point functions: SARLock with n = 5 needs 31 DIPs, so a 16-iteration budget is inconclusive.
    await openTab(page, /Point functions/);
    await page.locator('#pf-block').selectOption('sarlock');
    await page.locator('#pf-n').selectOption('5');
    await page.locator('#pf-budget').selectOption('16');
    await page.locator('#pf-run').click();
    await only('#pf-out', 'budget');
    // No key gates: nothing to attack.
    await lockWith(page, '', '');
    await openTab(page, /The SAT attack/);
    await page.locator('#at-reset').click();
    await only('#at-out', 'nothing');
  });

  test('review L1 and L3: the scope line beside every count, and the four-key example re-derived before any solver statistic', async ({ page }) => {
    await boot(page, 'dark');
    // L3: the example, evaluated here from its written formula: Y = XNOR(XOR(NAND(A, B), K0), K1).
    const table = page.locator('#wh-tiny');
    await expect(table).toBeVisible();
    const y = (a: number, b: number, k0: number, k1: number): number => 1 ^ ((1 - (a & b)) ^ k0 ^ k1);
    const keys = ['00', '01', '10', '11'];
    const cols = new Set<string>();
    for (const key of keys) {
      const want = [0, 1, 2, 3].map((r) => String(y(r >> 1, r & 1, Number(key[0]), Number(key[1])))).join('');
      cols.add(want);
      const got = (await table.locator(`td[data-key="${key}"]`).allTextContents()).join('');
      expect(got, key).toBe(want);
      await expect(table.locator('td[data-correct]').nth(keys.indexOf(key))).toHaveAttribute('data-correct', String(want === '1110'));
    }
    expect(cols.size).toBe(2);
    await expect(page.locator('#wh-tiny-count')).toContainText(`Key space: 4 keys. Behaviours (equivalence classes): ${cols.size}. The keys 01 and 10 both compute NAND`);
    await expect(page.locator('#wh-glossary dt')).toHaveText(['Netlist', 'Gate', 'Input', 'Key', 'Output']);
    // The example comes before the c17 table and before any exhibit with solver counts.
    expect(await page.evaluate(() => {
      const ex = document.getElementById('wh-tiny')!;
      const c17 = document.getElementById('wh-c17')!;
      return (ex.compareDocumentPosition(c17) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    })).toBe(true);
    // L1: the scope line sits beside the counts in exhibits 03, 04 and 05.
    for (const [tab, id] of [[/The SAT attack/, 'at-scope'], [/The recovered key/, 'rc-scope'], [/Point functions/, 'pf-scope']] as const) {
      await openTab(page, tab);
      const line = page.locator(`#${id}`);
      await expect(line).toBeVisible();
      await expect(line).toContainText('Small educational circuit.');
      await expect(line).toContainText('c17 has 5 inputs and 6 gates, and the chip is simulated');
      await expect(line).toContainText('production chips, real fabrication processes or obfuscated commercial netlists');
    }
  });

  test('retirement: a new circuit retires the attack; re-selecting the same oracle keeps it', async ({ page }) => {
    await boot(page, 'dark');
    await lockWith(page, 'N1, N7', '10');
    await openTab(page, /The SAT attack/);
    await page.locator('#at-step').click();
    await expect(page.locator('#at-steps tbody tr')).toHaveCount(1);
    await page.locator('#at-oracle').dispatchEvent('change');
    await expect(page.locator('#at-steps tbody tr')).toHaveCount(1);
    await lockWith(page, 'N1, N7', '01');
    await openTab(page, /The SAT attack/);
    await expect(page.locator('#at-out .evidence-retired')).toContainText('no longer belongs to it');
    await expect(page.locator('#at-steps')).toHaveCount(0);
    await expect(page.locator('#at-step')).toBeDisabled();
    await page.locator('#at-reset').click();
    await expect(page.locator('#at-circuit')).toContainText('N1, N7');
    await expect(page.locator('#at-step')).toBeEnabled();
  });

  test('the negative claim: two cancelling XNOR key gates pass every check, and the recovered key is not the inserted one', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /The recovered key/);
    // 1. Reached through the UI.
    await page.locator('#rc-fixture').click();
    const out = page.locator('#rc-out');
    await expect(out.locator('.verdict[data-verdict="correct-not-inserted"]')).toHaveText(/FUNCTIONALLY CORRECT — AND NOT THE INSERTED KEY/);
    // 2. Every check the page makes in this state is green.
    const checks = await out.locator('#rc-checks [data-check]').evaluateAll((n) => n.map((e) => `${(e as HTMLElement).dataset.check}:${(e as HTMLElement).dataset.ok}`));
    expect(checks).toEqual(['dips-distinguish:true', 'answers-reproduced:true', 'no-dip-left:true', 'equivalent:true']);
    await expect(out.locator('[data-enforced="false"]')).toHaveCount(0);
    await expect(out.locator('.check-fail')).toHaveCount(0);
    type Data = { lockedBench: string; inserted: string; recovered: string; dips: { dip: string; oracle: string }[]; rows: { row: number; original: string; unlocked: string }[] };
    const d = await raw<Data>(page, 'rc-raw');
    const b = parse(d.lockedBench);
    expect(d.inserted).toBe('11');
    expect(d.recovered).not.toBe(d.inserted);
    expect(unlocks(b, d.recovered)).toBe(true);
    expect(unlocks(b, d.inserted)).toBe(true);
    for (const r of d.rows) expect(r.unlocked).toBe(c17(r.row));
    for (const x of d.dips) expect(run(b, parseInt(x.dip, 2), d.recovered)).toBe(x.oracle);
    // No input tells the two keys apart.
    for (let r = 0; r < 32; r++) expect(run(b, r, d.recovered)).toBe(run(b, r, d.inserted));
    await expect(page.locator('#rc-keys tr[data-row="same"]')).toContainText('differs');
    // 3. The limitation is on screen, tied to this fixture.
    const claim = out.locator('.negative-claim[data-claim="negative"]');
    await expect(claim).toBeVisible();
    await expect(claim).toContainText('The recovered key unlocks this chip’s function. It is not necessarily the key the designer inserted — functional equivalence is all the oracle can certify.');
    await expect(claim).toContainText('Every check above passed');
  });

  test('point functions: SARLock and Anti-SAT need 2^n − 1 and 2^n DIPs, re-derived from the published DIPs and netlist', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Point functions/);
    type Data = { block: string; n: number; lockedBench: string; insertedKey: string; status: string; iterations: number; key: string; dips: { dip: string; oracle: string }[]; corruption: { wrongKeys: number; corruptedRows: number } };
    for (const [block, n] of [['sarlock', 4], ['sarlock', 3], ['antisat', 4], ['antisat', 2]] as const) {
      await page.locator('#pf-block').selectOption(block);
      await page.locator('#pf-n').selectOption(String(n));
      await page.locator('#pf-run').click();
      await expect.poll(async () => (await raw<Data>(page, 'pf-raw')).block + (await raw<Data>(page, 'pf-raw')).n).toBe(`${block}${n}`);
      const d = await raw<Data>(page, 'pf-raw');
      const b = parse(d.lockedBench);
      const L = block === 'sarlock' ? n : 2 * n;
      expect(b.keys).toHaveLength(L);
      // The solver's key and the inserted one unlock the chip; the chip answered as c17.
      expect(unlocks(b, d.insertedKey)).toBe(true);
      expect(unlocks(b, d.key)).toBe(true);
      for (const x of d.dips) expect(x.oracle).toBe(c17(parseInt(x.dip, 2)));
      // Every DIP hits a different n-bit comparator pattern.
      expect(new Set(d.dips.map((x) => x.dip.slice(0, n))).size).toBe(d.dips.length);
      expect(d.iterations).toBe(block === 'sarlock' ? 2 ** n - 1 : 2 ** n);
      // Corruption, counted here: correct keys are ks (SARLock) or Kl1 = Kl2 (Anti-SAT).
      let wrong = 0;
      let rows = 0;
      for (let i = 0; i < 2 ** L; i++) {
        const k = keyOf(i, L);
        if (unlocks(b, k)) continue;
        wrong++;
        for (let r = 0; r < 32; r++) rows += Number(run(b, r, k) !== c17(r));
      }
      expect(wrong).toBe(block === 'sarlock' ? 2 ** n - 1 : 2 ** (2 * n) - 2 ** n);
      expect(d.corruption).toEqual({ wrongKeys: wrong, corruptedRows: rows });
      expect(rows).toBe(wrong * 2 ** (5 - n));
      await expect(page.locator('#pf-out .verdict[data-verdict="as-predicted"]')).toBeVisible();
      await expect(page.locator('#pf-compare tr[data-lock] [data-field="dips"]').first()).toHaveText(String(d.iterations));
    }
  });

  test('removal: the netlist with the block stripped is c17 on 32 of 32 rows, evaluated by the test; SARLock’s mask spells the key', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Point functions/);
    for (const block of ['sarlock', 'antisat']) {
      await page.locator('#pf-block').selectOption(block);
      await page.locator('#pf-run').click();
      await page.locator('#pf-strip').click();
      await expect(page.locator('#pf-removal .verdict[data-verdict="removed"]')).toBeVisible();
      const r = await raw<{ picked: string; ads: { gate: string; ads: number }[]; strippedBench: string; agreeWithC17: number }>(page, 'pf-removal-raw');
      const b = parse(r.strippedBench);
      expect(b.keys).toEqual([]);
      expect(Array.from({ length: 32 }, (_, i) => run(b, i, '')).join('')).toBe(KAT_A);
      expect(r.agreeWithC17).toBe(32);
      expect(r.ads[0].ads).toBeCloseTo(1 - 2 * 0.5 ** 4, 10);
      if (block === 'sarlock') {
        const d = await raw<{ insertedKey: string }>(page, 'pf-raw');
        await expect(page.locator('#pf-mask')).toContainText(`spelling ${d.insertedKey}`);
      }
    }
  });
});
