import { C17 } from '../circuit/c17';
import { placementLabel } from '../circuit/lock';
import { evaluate, toBench, type Bit } from '../circuit/netlist';
import { chipOracle, tamperedOracle } from '../attack/oracle';
import { checkRecovered } from '../attack/recover';
import { SatAttack } from '../attack/satattack';
import { design, onDesign, setDesign } from './state';
import { checkRow, evidenceRetired, h, panelIntro, rawData, select, selectWrap, threatModel, verdict } from './dom';
import { INCONCLUSIVE, scopeLine, statusVerdict } from './status';

export const NEGATIVE_CLAIM = 'The recovered key unlocks this chip’s function. It is not necessarily the key the designer inserted — functional equivalence is all the oracle can certify.';
export const FIXTURE = { wires: 'N16, N16', key: [1, 1] as Bit[] };

export function renderRecoverPanel(root: HTMLElement): void {
  const oracleSel = select('rc-oracle', [['honest', 'The activated chip (honest)'], ['tampered', 'A tampered chip (control)']], 'honest');
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'rc-run' }, 'Run the whole attack on exhibit 02’s circuit');
  const fixture = h('button', { type: 'button', class: 'btn btn-ghost', id: 'rc-fixture' }, 'Load two key gates that cancel (XNOR, XNOR on N16) and attack');
  const out = h('div', { id: 'rc-out', 'aria-live': 'polite' });
  let version = -1;
  let shownOracle = '';

  function attack(): void {
    const d = design();
    version = d.version;
    shownOracle = oracleSel.value;
    const L = d.locked;
    const oracle = oracleSel.value === 'tampered' ? tamperedOracle(L.netlist, L.key) : chipOracle(L.netlist, L.key);
    const a = new SatAttack(L.netlist, oracle);
    const s = a.run();
    const head = h('p', { class: 'result-line', id: 'rc-circuit' }, h('strong', {}, 'Circuit: '), L.specs.length ? `c17 with key gates on ${L.specs.map(placementLabel).join(', ')}; inserted key ${L.key.join('')}. ` : 'c17 with no key gates. ', `Oracle: ${oracle.label}.`);
    if (s.status !== 'done') {
      const v =
        s.status === 'nothing'
          ? statusVerdict('nothing', 'alarm', 'NOTHING TO RECOVER: exhibit 02’s circuit has no key gates.')
          : s.status === 'inconsistent'
            ? statusVerdict('inconsistent', 'alarm', `NO KEY — the solver proved that no key reproduces all ${s.queries} of the chip’s answers. The chip is not a fixed function of this netlist.`)
            : statusVerdict('budget', 'alarm', `NOT FINISHED WITHIN THE BUDGET. ${INCONCLUSIVE}`);
      v.setAttribute('data-verdict', s.status);
      out.replaceChildren(head, v);
      return;
    }
    const rec = s.key!;
    const c = checkRecovered(C17, L.netlist, rec, L.key);
    // The checks the page makes on this run, each computed here from the run itself.
    const dipsRechecked = s.steps.every((st) => st.y1.join('') !== st.y2.join(''));
    const answersMatched = s.steps.every((st) => evaluate(L.netlist, st.dip, rec).join('') === st.oracle.join(''));
    const checks = [
      { key: 'dips-distinguish', ok: dipsRechecked, text: s.iterations === 1 ? 'The one DIP, re-evaluated on the circuit, gave its two keys different outputs' : `Each of the ${s.iterations} DIPs, re-evaluated on the circuit, gave its two keys different outputs` },
      { key: 'answers-reproduced', ok: answersMatched, text: s.queries === 1 ? 'The recovered key reproduces the chip’s one answer' : `The recovered key reproduces all ${s.queries} of the chip’s answers` },
      { key: 'no-dip-left', ok: s.status === 'done', text: 'The solver proved no distinguishing input is left' },
      { key: 'equivalent', ok: c.functionallyCorrect, text: `Unlocked with the recovered key, the netlist matches c17 on ${c.agree} of ${c.total} inputs (the designer’s check)` },
    ];
    const v =
      c.verdict === 'correct-not-inserted'
        ? verdict('pass', 'FUNCTIONALLY CORRECT — AND NOT THE INSERTED KEY')
        : c.verdict === 'correct-and-inserted'
          ? verdict('pass', 'FUNCTIONALLY CORRECT — and, this time, bit for bit the inserted key')
          : verdict('alarm', `NOT FUNCTIONALLY CORRECT — the key the solver returned is wrong on ${c.total - c.agree} of ${c.total} inputs. The answers it was built from did not all come from one function.`);
    v.setAttribute('data-verdict', c.verdict);
    v.setAttribute('data-status', 'done');
    out.replaceChildren(
      head,
      h('ul', { class: 'check-list', id: 'rc-checks', role: 'list', 'aria-label': 'The checks on the recovered key' }, ...checks.map((k) => checkRow(k.ok, k.text, k.key))),
      v,
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Recovered and inserted key, bit by bit', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'rc-keys' },
          h('caption', { class: 'sr-caption' }, 'The recovered key and the inserted key, bit by bit'),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Key bit'), ...rec.map((_, i) => h('th', { scope: 'col', class: 'num' }, `K${i}`)))),
          h('tbody', {},
            h('tr', { 'data-row': 'recovered' }, h('th', { scope: 'row' }, 'Recovered'), ...rec.map((b) => h('td', { class: 'num' }, String(b)))),
            h('tr', { 'data-row': 'inserted' }, h('th', { scope: 'row' }, 'Inserted'), ...L.key.map((b) => h('td', { class: 'num' }, String(b)))),
            h('tr', { 'data-row': 'same' }, h('th', { scope: 'row' }, 'Same bit?'), ...rec.map((b, i) => h('td', { class: 'num' }, b === L.key[i] ? '✓' : '✕ differs'))),
          ),
        ),
      ),
      h('p', { class: 'result-line', id: 'rc-summary' }, `Bitwise: ${c.bitwiseEqual ? 'equal' : `${c.differingBits.length} of ${rec.length} bits differ`}. Functionally: ${c.agree} of ${c.total} inputs agree with c17.`),
      c.verdict === 'correct-not-inserted'
        ? h('div', { class: 'negative-claim', 'data-claim': 'negative' }, h('p', { class: 'negative-claim-title' }, 'What the attack does NOT give you'), h('p', {}, NEGATIVE_CLAIM), h('p', {}, 'Every check above passed. The key is still not the designer’s: two key gates in series on one wire act as one key gate keyed by the XOR of their bits, so 00 and 11 behave the same, and no input can tell them apart.'))
        : '',
      rawData('rc-raw', 'The locked netlist, both keys, the 32-row comparison and the checks as data', {
        lockedBench: toBench(L.netlist),
        placements: L.specs.map((sp) => ({ net: sp.net, branch: sp.branch ?? null, type: sp.bit ? 'XNOR' : 'XOR' })),
        inserted: L.key.join(''),
        recovered: rec.join(''),
        dips: s.steps.map((st) => ({ dip: st.dip.join(''), oracle: st.oracle.join('') })),
        rows: c.rows,
        checks: checks.map((k) => ({ key: k.key, ok: k.ok })),
        verdict: c.verdict,
      }),
    );
  }

  run.addEventListener('click', attack);
  fixture.addEventListener('click', () => {
    setDesign(FIXTURE.wires, FIXTURE.key);
    oracleSel.value = 'honest';
    attack();
  });
  oracleSel.addEventListener('change', () => {
    if (oracleSel.value !== shownOracle) attack();
  });
  onDesign(() => {
    if (root.isConnected && design().version !== version) out.replaceChildren(evidenceRetired('The circuit changed in exhibit 02, so this check no longer belongs to it. Run the attack again.'));
  });

  root.replaceChildren(
    panelIntro(
      'The recovered key',
      'When no DIP is left, the solver hands back a key. Is it right? The foundry cannot fully check — it does not have the original circuit — but the designer can: unlock the netlist with the recovered key and compare it with c17 on all 32 inputs.',
      'The attack promises a key that makes the chip compute the right function. It does not promise the designer’s key, bit for bit. Two different keys can lock the same function: then no input, and so no query, can tell them apart.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Run and judge'), h('div', { class: 'control' }, h('label', { for: 'rc-oracle' }, 'Oracle'), selectWrap(oracleSel)), h('div', { class: 'action-row' }, run, fixture)),
    out,
    scopeLine('rc-scope'),
    threatModel({
      attacker: 'As in exhibit 03: the locked netlist and one activated chip.',
      access: 'The chip’s input and output pins. The comparison with c17 on this page is the designer’s check, which the attacker cannot make.',
      trusted: 'The honest chip computes c17; the designer’s copy of c17 is the reference.',
      success: 'The recovered key makes the netlist compute c17 on every input — whether or not it equals the inserted key.',
      notShown: 'That a functionally correct key is worth less to a pirate than the inserted one. For making working copies it is worth exactly as much.',
    }),
  );
  attack();
}
