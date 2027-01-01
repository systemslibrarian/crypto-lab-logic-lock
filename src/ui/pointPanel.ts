import { C17 } from '../circuit/c17';
import { lock } from '../circuit/lock';
import { toBench, type Bit } from '../circuit/netlist';
import { agreement, COUNTERMEASURES, corruption, spsRemoval, type Countermeasure } from '../attack/countermeasure';
import { chipOracle } from '../attack/oracle';
import { satAttack, type AttackState } from '../attack/satattack';
import { randomBits } from './state';
import { evidenceRetired, h, note, panelIntro, rawData, select, selectWrap, threatModel, verdict } from './dom';
import { INCONCLUSIVE, scopeLine, STATUS_LABEL, statusVerdict } from './status';

const bits = (b: readonly number[]): string => b.join('');
const isCorrect = (cm: Countermeasure, n: number, ks: readonly Bit[]) => (k: Bit[]): boolean =>
  cm.id === 'sarlock' ? bits(k) === bits(ks) : bits(k.slice(0, n)) === bits(k.slice(n));

export function renderPointPanel(root: HTMLElement): void {
  const blockSel = select('pf-block', [['sarlock', 'SARLock: comparator and mask'], ['antisat', 'Anti-SAT: g and its complement']], 'sarlock');
  const nSel = select('pf-n', [['2', '2 inputs'], ['3', '3 inputs'], ['4', '4 inputs'], ['5', '5 inputs']], '4');
  const budgetSel = select('pf-budget', [['64', '64 iterations'], ['16', '16 iterations']], '64');
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'pf-run' }, 'Lock c17 with the block and attack');
  const strip = h('button', { type: 'button', class: 'btn btn-ghost', id: 'pf-strip' }, 'Strip the block from the netlist');
  const sweep = h('button', { type: 'button', class: 'btn btn-ghost', id: 'pf-sweep' }, 'Attack n = 2, 3, 4 and 5');
  const out = h('div', { id: 'pf-out', 'aria-live': 'polite' });
  const removal = h('div', { id: 'pf-removal', 'aria-live': 'polite' });
  const sweepOut = h('div', { id: 'pf-sweep-out', 'aria-live': 'polite' });
  let current: { cm: Countermeasure; n: number; ks: Bit[]; net: ReturnType<Countermeasure['build']>; s: AttackState } | null = null;

  function attack(): void {
    const cm = COUNTERMEASURES[blockSel.value as 'sarlock' | 'antisat'];
    const n = Number(nSel.value);
    const a = randomBits(n);
    const ks = cm.id === 'sarlock' ? a : [...a, ...a];
    const net = cm.build(C17, n, ks);
    const s = satAttack(net, chipOracle(net, ks), { maxIterations: Number(budgetSel.value) });
    current = { cm, n, ks, net, s };
    shown = settings();
    removal.replaceChildren();
    const expected = cm.expectedDips(n);
    const cor = corruption(net, C17, isCorrect(cm, n, ks));
    // The same number of key bits spent on plain XOR key gates (on the inputs, then the gates), for comparison.
    const L = cm.keyLength(n);
    const xorWires = ['N1', 'N2', 'N3', 'N6', 'N7', 'N10', 'N11', 'N16', 'N19', 'N22'].slice(0, L);
    // Ten key bits for Anti-SAT with n = 5: past exhibit 02's limit of eight, allowed here for the comparison only.
    const xl = lock(C17, xorWires.map((w) => ({ net: w, bit: 0 as Bit })), 10);
    const xcor = corruption(xl.netlist, C17, (k) => k.every((b) => b === 0));
    const xs = satAttack(xl.netlist, chipOracle(xl.netlist, xl.key));
    let v: HTMLElement;
    if (s.status === 'budget') {
      v = statusVerdict('budget', 'alarm', `NOT FINISHED WITHIN THE BUDGET — ${s.iterations} DIPs used and keys still in play. This block needs ${expected}. ${INCONCLUSIVE}`);
    } else if (s.status === 'done') {
      v = statusVerdict('done', 'pass', `${s.iterations} DIPs — the construction predicts ${cm.id === 'sarlock' ? '2ⁿ − 1' : '2ⁿ'} = ${expected}. The solver’s key ${bits(s.key!)} is ${isCorrect(cm, n, ks)(s.key!) ? 'correct' : 'WRONG'}.`);
    } else v = statusVerdict(s.status, 'fail', 'no key is reported.');
    v.setAttribute('data-verdict', s.status === 'done' ? (s.iterations === expected ? 'as-predicted' : 'off-prediction') : s.status);
    out.replaceChildren(
      v,
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'The block against plain XOR locking', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'pf-compare' },
          h('caption', { class: 'sr-caption' }, 'The point-function block against plain XOR key gates with the same number of key bits'),
          h('thead', {}, h('tr', {}, ...['Lock', 'Key bits', 'DIPs the attack needed', 'Rows a wrong key corrupts'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {},
            h('tr', { 'data-lock': cm.id }, h('th', { scope: 'row' }, `${cm.name}, n = ${n}`), h('td', { class: 'num' }, String(L)), h('td', { class: 'num', 'data-field': 'dips' }, s.status === 'done' ? String(s.iterations) : `${s.iterations}+ (budget)`), h('td', { class: 'num', 'data-field': 'corrupted' }, `${cor.corruptedRows} of ${cor.wrongKeys * 32} (${cor.corruptedRows / cor.wrongKeys} per wrong key, of 32)`)),
            h('tr', { 'data-lock': 'xor' }, h('th', { scope: 'row' }, `XOR key gates on ${xorWires.join(', ')}`), h('td', { class: 'num' }, String(L)), h('td', { class: 'num', 'data-field': 'dips' }, String(xs.iterations)), h('td', { class: 'num', 'data-field': 'corrupted' }, `${xcor.corruptedRows} of ${xcor.wrongKeys * 32} (${(xcor.corruptedRows / xcor.wrongKeys).toFixed(1)} per wrong key, of 32)`)),
          ),
        ),
      ),
      h('p', { class: 'help' }, `A wrong ${cm.name} key is wrong on ${32 / 2 ** n} of 32 rows — so it can take many queries to catch, and a chip built with it is nearly right.`),
      rawData('pf-raw', 'The protected netlist, the key, every DIP and the corruption counts as data', {
        block: cm.id,
        n,
        lockedBench: toBench(net),
        insertedKey: bits(ks),
        status: s.status,
        iterations: s.iterations,
        expectedDips: expected,
        key: s.key ? bits(s.key) : null,
        dips: s.steps.map((d) => ({ dip: bits(d.dip), oracle: bits(d.oracle) })),
        corruption: { wrongKeys: cor.wrongKeys, corruptedRows: cor.corruptedRows },
        xor: { wires: xorWires, dips: xs.iterations, wrongKeys: xcor.wrongKeys, corruptedRows: xcor.corruptedRows },
      }),
    );
  }

  function stripBlock(): void {
    if (!current) return;
    const { cm, n, ks, net } = current;
    const r = spsRemoval(net);
    const same = r.stripped ? agreement(r.stripped, C17) : 0;
    const maskGate = net.gates.find((g) => g.out === 'mask');
    const readKs = maskGate ? maskGate.ins.map((f) => (f.startsWith('!') ? 0 : 1)).join('') : null;
    const v = r.stripped && same === 32
      ? verdict('alarm', `BLOCK REMOVED — the netlist without it matches c17 on 32 of 32 inputs, with no key and no chip.`)
      : verdict('fail', `NOT REMOVED — ${r.reason}`);
    v.setAttribute('data-verdict', r.stripped && same === 32 ? 'removed' : 'not-removed');
    removal.replaceChildren(
      h('h3', {}, 'Signal probability skew: finding the block from the netlist alone'),
      h('p', {}, `Skew is Pr[signal = 1] − ½, counted here over all 32 inputs and all ${2 ** net.keys.length} keys. The gate whose two inputs have the most different skews is taken as the block’s output: here ${r.picked}.`),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Gates ranked by the difference of their input skews', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'pf-ads' },
          h('caption', { class: 'sr-caption' }, 'The five two-input gates with the largest absolute difference of input skew'),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Gate'), h('th', { scope: 'col' }, 'Difference of input skews'))),
          h('tbody', {}, ...r.ads.slice(0, 5).map((a, i) => h('tr', { 'data-gate': a.gate, class: i === 0 ? 'row-mine' : '' }, h('th', { scope: 'row' }, h('code', {}, a.gate), i === 0 ? ' ← picked' : ''), h('td', { class: 'num' }, a.ads.toFixed(4))))),
        ),
      ),
      h('p', { class: 'help' }, `Yasin et al. predict 1 − 2 · 0.5ⁿ = ${(1 - 2 * 0.5 ** n).toFixed(4)} for the block’s output gate.`),
      v,
      cm.id === 'sarlock' && readKs
        ? h('p', { class: 'result-line', id: 'pf-mask' }, h('strong', {}, 'And the mask gives the key away: '), `its inputs read K0…K${n - 1} straight or inverted, spelling ${readKs}; the designer’s key is ${bits(ks)} — ${readKs === bits(ks) ? 'the same' : 'different'}.`)
        : '',
      rawData('pf-removal-raw', 'The skews, the ranking and the stripped netlist as data', {
        picked: r.picked,
        ads: r.ads.slice(0, 8),
        skews: r.skews.map((x) => ({ net: x.net, ones: x.ones, total: x.total })),
        strippedBench: r.stripped ? toBench(r.stripped) : null,
        agreeWithC17: same,
      }),
    );
  }

  function runSweep(): void {
    const cm = COUNTERMEASURES[blockSel.value as 'sarlock' | 'antisat'];
    const rows = [2, 3, 4, 5].map((n) => {
      const a = randomBits(n);
      const ks = cm.id === 'sarlock' ? a : [...a, ...a];
      const net = cm.build(C17, n, ks);
      const s = satAttack(net, chipOracle(net, ks), { maxIterations: 64 });
      return { n, keyBits: cm.keyLength(n), dips: s.iterations, status: s.status, expected: cm.expectedDips(n) };
    });
    const max = Math.max(...rows.map((r) => r.dips), 1);
    sweepOut.replaceChildren(
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'DIPs needed as the block grows', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'pf-sweep-table' },
          h('caption', { class: 'sr-caption' }, `${cm.name}: DIPs the attack needed for each n, against the construction’s prediction`),
          h('thead', {}, h('tr', {}, ...['n', 'Key bits', 'DIPs needed', 'Predicted', ''].map((c, i) => h('th', { scope: 'col' }, c || (i === 4 ? 'Bar' : ''))))),
          h('tbody', {}, ...rows.map((r) => h('tr', { 'data-n': String(r.n) },
            h('th', { scope: 'row', class: 'num' }, String(r.n)),
            h('td', { class: 'num' }, String(r.keyBits)),
            h('td', { class: 'num', 'data-field': 'dips', 'data-status': r.status }, r.status === 'done' ? String(r.dips) : `${r.dips} (${STATUS_LABEL[r.status]})`),
            h('td', { class: 'num', 'data-field': 'expected' }, String(r.expected)),
            h('td', { class: 'bar-cell' }, h('span', { class: 'bar', style: `width:${(100 * r.dips) / max}%`, 'aria-hidden': 'true' }), h('span', { class: 'sr-only' }, `${r.dips} DIPs`)),
          ))),
        ),
      ),
      h('p', { class: 'help' }, 'Each step of n doubles the DIPs. One more comparator input costs the designer a few gates and the attacker twice the queries. The doubling is the construction’s; the counts themselves are c17’s.'),
    );
  }

  run.addEventListener('click', attack);
  strip.addEventListener('click', stripBlock);
  sweep.addEventListener('click', runSweep);
  const settings = (): string => `${blockSel.value}|${nSel.value}|${budgetSel.value}`;
  let shown = '';
  for (const s of [blockSel, nSel, budgetSel]) {
    s.addEventListener('change', () => {
      if (settings() === shown) return;
      out.replaceChildren(evidenceRetired('The block changed. Lock and attack again to see its numbers.'));
      removal.replaceChildren();
      sweepOut.replaceChildren();
      current = null;
      shown = '';
    });
  }

  root.replaceChildren(
    panelIntro(
      'Point functions against the SAT attack',
      'The SAT attack is fast when each DIP throws out many keys at once. The countermeasures that followed make sure each DIP throws out almost none. A point function is 1 on exactly one input pattern; built into the lock, it means a wrong key corrupts the output on one comparator pattern only.',
      'SARLock adds a comparator that fires when the input equals the key, and a mask that silences it for the correct key. Anti-SAT feeds the input, XORed with two key halves, into an AND and a NAND; their AND fires on one pattern unless the halves match. Both XOR the result into an output: here, N22.',
    ),
    h(
      'fieldset',
      { class: 'controls' },
      h('legend', {}, 'The block'),
      h('div', { class: 'control' }, h('label', { for: 'pf-block' }, 'Countermeasure'), selectWrap(blockSel)),
      h('div', { class: 'control' }, h('label', { for: 'pf-n' }, 'Comparator inputs n (from N1, N2, N3, N6, N7)'), selectWrap(nSel)),
      h('div', { class: 'control' }, h('label', { for: 'pf-budget' }, 'Iteration budget'), selectWrap(budgetSel)),
      h('div', { class: 'action-row' }, run, strip, sweep),
    ),
    out,
    sweepOut,
    scopeLine('pf-scope'),
    removal,
    note('caveat', 'The price is corruption: a wrong key is wrong on only one pattern in 2ⁿ, so a pirate with a wrong key still has a chip that is almost right. And the block is a separate, recognisable piece of logic — which is what the removal attack uses.'),
    threatModel({
      attacker: 'The foundry with the protected netlist; for the SAT attack, also one activated chip.',
      access: 'For the SAT attack: input and output pins. For the removal: the netlist alone, no chip at all.',
      trusted: 'That the block is the construction in the papers: comparator and mask (SARLock, as Yasin et al. describe it) or g = AND with its complement (Anti-SAT).',
      success: 'SAT attack: a correct key. Removal: a netlist that computes c17 with no key.',
      notShown: 'The obfuscation both papers add (random XOR/XNOR types, inverters pushed into neighbouring logic, extra multiplexers). It makes the block harder to find; Yasin et al. analyse that obfuscated form too (§3.5 and after). Here the block is plain, so this exhibit shows the idea of the removal, not its cost on a hardened design.',
    }),
  );
  attack();
}
