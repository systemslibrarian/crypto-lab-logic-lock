import { placementLabel } from '../circuit/lock';
import { keyBits, toBench } from '../circuit/netlist';
import { chipOracle, tamperedOracle, type Oracle } from '../attack/oracle';
import { ENUMERATE_UP_TO, SatAttack, type AttackState, type DipStep } from '../attack/satattack';
import { design, onDesign } from './state';
import { evidenceRetired, h, note, panelIntro, rawData, select, selectWrap, threatModel } from './dom';
import { EQUIVALENT_NOT_IDENTICAL, INCONCLUSIVE, scopeLine, statusVerdict } from './status';

const bits = (b: readonly number[]): string => b.join('');

/** A drawing of the key space: one cell per key, ruled-out keys crossed and numbered by the iteration that ruled them out. */
export function keySpaceMap(id: string, consistent: readonly boolean[], ruledAt: readonly number[], L: number): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const n = consistent.length;
  const cols = Math.min(16, n);
  const rows = Math.ceil(n / cols);
  const c = n <= 64 ? 34 : 22;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${cols * c + 2} ${rows * c + 2}`);
  svg.setAttribute('class', 'keyspace');
  svg.setAttribute('id', id);
  svg.setAttribute('role', 'img');
  const live = consistent.filter(Boolean).length;
  svg.setAttribute('aria-label', `Key space of ${n} keys: ${live} still consistent with every answer, ${n - live} ruled out.`);
  consistent.forEach((ok, i) => {
    const x = (i % cols) * c + 1;
    const y = Math.floor(i / cols) * c + 1;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', ok ? 'ks-live' : 'ks-out');
    g.setAttribute('data-key-index', String(i));
    const rect = document.createElementNS(NS, 'rect');
    Object.entries({ x: x + 2, y: y + 2, width: c - 4, height: c - 4, rx: 3 }).forEach(([k, v]) => rect.setAttribute(k, String(v)));
    g.append(rect);
    if (!ok) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M${x + 6} ${y + 6} L${x + c - 6} ${y + c - 6} M${x + c - 6} ${y + 6} L${x + 6} ${y + c - 6}`);
      g.append(p);
    }
    if (c >= 30) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', String(x + c / 2));
      t.setAttribute('y', String(y + c / 2 + 4));
      t.setAttribute('text-anchor', 'middle');
      t.textContent = ok ? '✓' : String(ruledAt[i]);
      g.append(t);
    }
    svg.append(g);
  });
  void L;
  return svg;
}

export function attackVerdict(s: AttackState, oracle: Oracle): HTMLElement {
  const n = (k: number, one: string, many: string): string => `${k} ${k === 1 ? one : many}`;
  const v =
    s.status === 'done'
      ? statusVerdict('done', 'pass', `NO DISTINGUISHING INPUT LEFT after ${n(s.iterations, 'DIP', 'DIPs')} and ${n(s.queries, 'query', 'queries')}: every key still consistent behaves the same. The solver’s key: ${bits(s.key!)}. ${EQUIVALENT_NOT_IDENTICAL} Exhibit 04 checks.`)
      : s.status === 'inconsistent'
        ? statusVerdict('inconsistent', 'alarm', `UNSAT — no key reproduces all ${s.queries} answers. The oracle is not a fixed function this netlist computes with any one key (${oracle.label}).`)
        : s.status === 'budget'
          ? statusVerdict('budget', 'alarm', `NOT FINISHED WITHIN THE BUDGET after ${s.iterations} iterations. ${INCONCLUSIVE}`)
          : s.status === 'nothing'
            ? statusVerdict('nothing', 'alarm', 'NOTHING TO ATTACK: the netlist has no key inputs.')
            : statusVerdict('running', 'info', `${n(s.iterations, 'DIP', 'DIPs')} so far. Press “Next iteration” to ask the solver for another.`);
  v.setAttribute('data-verdict', s.status === 'done' && s.iterations === 0 ? 'no-dip' : s.status);
  return v;
}

export function stepTable(id: string, steps: readonly DipStep[]): HTMLElement {
  return h(
    'div',
    { class: 'table-wrap', role: 'region', 'aria-label': 'Every iteration of the attack', tabindex: '0' },
    h(
      'table',
      { class: 'compare-table', id },
      h('caption', { class: 'sr-caption' }, 'Each iteration: the distinguishing input, the two keys, their outputs on it, the chip’s answer and the keys left'),
      h('thead', {}, h('tr', {}, ...['#', 'DIP (N1 N2 N3 N6 N7)', 'K1', 'K2', 'K1 gives', 'K2 gives', 'Chip says', 'Keys left'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, ...steps.map((d) => h('tr', { 'data-iteration': String(d.iteration) },
        h('th', { scope: 'row', class: 'num' }, String(d.iteration)),
        h('td', {}, h('code', {}, bits(d.dip)), ` (row ${d.dipRow})`),
        h('td', {}, h('code', {}, bits(d.k1))),
        h('td', {}, h('code', {}, bits(d.k2))),
        h('td', {}, h('code', {}, bits(d.y1)), bits(d.y1) === bits(d.oracle) ? ' ✓' : ' ✕'),
        h('td', {}, h('code', {}, bits(d.y2)), bits(d.y2) === bits(d.oracle) ? ' ✓' : ' ✕'),
        h('td', {}, h('code', {}, bits(d.oracle))),
        h('td', { class: 'num' }, d.keysAfter === undefined ? '—' : `${d.keysBefore} → ${d.keysAfter}`),
      ))),
    ),
  );
}

export function renderAttackPanel(root: HTMLElement): void {
  const oracleSel = select('at-oracle', [['honest', 'The activated chip (honest)'], ['tampered', 'A tampered chip (control: not a fixed function)']], 'honest');
  const budgetSel = select('at-budget', [['64', '64 iterations'], ['8', '8 iterations'], ['2', '2 iterations']], '64');
  const step = h('button', { type: 'button', class: 'btn btn-primary', id: 'at-step' }, 'Next iteration');
  const runAll = h('button', { type: 'button', class: 'btn btn-ghost', id: 'at-run' }, 'Run to the end');
  const reset = h('button', { type: 'button', class: 'btn btn-ghost', id: 'at-reset' }, 'Start over');
  const circuit = h('p', { class: 'result-line', id: 'at-circuit' });
  const out = h('div', { id: 'at-out', 'aria-live': 'polite' });
  let attack: SatAttack;
  let oracle: Oracle;
  let version = -1;
  let settings = '';

  function start(): void {
    const d = design();
    version = d.version;
    settings = `${oracleSel.value}|${budgetSel.value}`;
    const L = d.locked;
    oracle = oracleSel.value === 'tampered' ? tamperedOracle(L.netlist, L.key) : chipOracle(L.netlist, L.key);
    attack = new SatAttack(L.netlist, oracle, { maxIterations: Number(budgetSel.value) });
    circuit.replaceChildren(
      h('strong', {}, 'Attacking: '),
      L.specs.length ? `c17 with ${L.specs.length} key gate${L.specs.length === 1 ? '' : 's'} on ${L.specs.map(placementLabel).join(', ')} — built in exhibit 02. ` : 'c17 with no key gates. ',
      `Oracle: ${oracle.label}.`,
    );
    show();
  }

  function show(): void {
    const s = attack.state;
    const L = design().locked;
    const last = s.steps.at(-1);
    const keyLen = L.netlist.keys.length;
    out.replaceChildren(
      attackVerdict(s, oracle),
      last
        ? h(
            'div',
            { class: 'dip-pair', id: 'at-last' },
            h('div', { class: 'dip-card' }, h('h3', {}, `Iteration ${last.iteration}: the solver’s DIP`), h('p', {}, 'Input ', h('code', {}, bits(last.dip)), ` (row ${last.dipRow}). Key K1 = `, h('code', {}, bits(last.k1)), ' gives ', h('code', {}, bits(last.y1)), '; key K2 = ', h('code', {}, bits(last.k2)), ' gives ', h('code', {}, bits(last.y2)), '. Re-evaluated on the circuit: they differ.')),
            h('div', { class: 'dip-card' }, h('h3', {}, 'The chip’s answer'), h('p', {}, 'N22 N23 = ', h('code', {}, bits(last.oracle)), '. Both keys must now reproduce it. ', last.keysAfter === undefined ? '' : `Keys consistent with every answer: ${last.keysBefore} → ${last.keysAfter} (${last.classesAfter} behaviour${last.classesAfter === 1 ? '' : 's'} left).`)),
          )
        : h('p', { class: 'help' }, 'The formula has two copies of the locked circuit sharing the input X, with keys K1 and K2, and asks for X where their outputs differ.'),
      s.steps.length ? stepTable('at-steps', s.steps) : '',
      s.space ? h('figure', { class: 'keyspace-fig' }, keySpaceMap('at-space', s.space.consistent, s.space.ruledAt, keyLen), h('figcaption', {}, `${s.space.remaining} of ${2 ** keyLen} keys are still consistent with every answer (✓); a crossed cell shows the iteration that ruled it out. They fall into ${s.space.classes} behaviour${s.space.classes === 1 ? '' : 's'}.`)) : keyLen > ENUMERATE_UP_TO ? note('info', `With ${keyLen} key bits the lab does not list every key.`) : '',
      s.space && s.space.remaining <= 16 && s.space.remaining > 0
        ? h('p', { class: 'result-line', id: 'at-live' }, h('strong', {}, 'Still consistent: '), s.space.consistent.map((c, i) => (c ? bits(keyBits(i, keyLen)) : '')).filter(Boolean).join(', '))
        : '',
      rawData('at-raw', 'The locked netlist, every iteration and the key space as data', {
        lockedBench: toBench(L.netlist),
        status: s.status,
        iterations: s.iterations,
        queries: s.queries,
        key: s.key ? bits(s.key) : null,
        steps: s.steps.map((d) => ({ iteration: d.iteration, dip: bits(d.dip), dipRow: d.dipRow, k1: bits(d.k1), k2: bits(d.k2), y1: bits(d.y1), y2: bits(d.y2), oracle: bits(d.oracle), keysBefore: d.keysBefore ?? null, keysAfter: d.keysAfter ?? null, formula: d.formula, solver: d.solver })),
        remaining: s.space ? s.space.consistent.map((c, i) => (c ? bits(keyBits(i, keyLen)) : null)).filter(Boolean) : null,
      }),
    );
    const done = s.status !== 'running';
    step.toggleAttribute('disabled', done);
    runAll.toggleAttribute('disabled', done);
  }

  function retiredIfStale(): boolean {
    if (design().version === version) return false;
    out.replaceChildren(evidenceRetired('The circuit changed in exhibit 02, so the attack shown here no longer belongs to it. Press “Start over” to attack the new circuit.'));
    step.setAttribute('disabled', '');
    runAll.setAttribute('disabled', '');
    return true;
  }

  step.addEventListener('click', () => {
    if (retiredIfStale()) return;
    attack.step();
    show();
  });
  runAll.addEventListener('click', () => {
    if (retiredIfStale()) return;
    attack.run();
    show();
  });
  reset.addEventListener('click', start);
  // A change event that leaves both settings as they were keeps the attack in progress (no-op guard).
  const changed = (): void => {
    if (`${oracleSel.value}|${budgetSel.value}` !== settings) start();
  };
  oracleSel.addEventListener('change', changed);
  budgetSel.addEventListener('change', changed);
  onDesign(() => {
    if (root.isConnected) retiredIfStale();
  });

  root.replaceChildren(
    panelIntro(
      'The SAT attack, one iteration at a time',
      'The foundry has the locked netlist and one working chip bought on the open market. It cannot see the key inside the chip, but it can apply any input and read the outputs. Subramanyan, Ray and Malik (2015) showed how to turn that into the key with a SAT solver.',
      'Take two copies of the locked circuit that share one input X but have their own keys, K1 and K2, and ask the solver: is there an X on which they disagree? Such an X is a distinguishing input pattern, a DIP. Apply it to the chip. At least one of the two keys got it wrong, and from now on both copies must agree with the chip on that input. Repeat until no DIP exists; then any key the solver still allows is functionally correct.',
    ),
    h(
      'fieldset',
      { class: 'controls' },
      h('legend', {}, 'The attack'),
      h('div', { class: 'control' }, h('label', { for: 'at-oracle' }, 'Oracle'), selectWrap(oracleSel)),
      h('div', { class: 'control' }, h('label', { for: 'at-budget' }, 'Iteration budget'), selectWrap(budgetSel)),
      h('div', { class: 'action-row' }, step, runAll, reset),
    ),
    circuit,
    out,
    scopeLine('at-scope'),
    note('info', 'The solver is a small CDCL solver written for this lab (src/sat/solver.ts), with a fixed decision order so runs repeat exactly. Every DIP it returns is evaluated again on the circuit before the chip is asked, and the keys left are counted by trying every key, independently of the solver.'),
    threatModel({
      attacker: 'The foundry: it holds the locked netlist and chooses every input it applies.',
      access: 'One activated chip, as a black box: input in, output out. No probing, no scan chain, no view of the key register.',
      trusted: 'That the chip computes one fixed function (the tampered control breaks exactly this), and that the netlist is the one fabricated.',
      success: 'No DIP remains, and the solver returns a key that reproduces every answer.',
      notShown: 'Cost on real designs: c17 has 5 inputs (32 input patterns) and at most 256 keys here. How many DIPs a large design needs is a research question, not something this page measures.',
    }),
  );
  start();
}
