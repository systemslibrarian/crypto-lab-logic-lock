import { C17, C17_BENCH } from '../circuit/c17';
import { placementLabel, PlacementError } from '../circuit/lock';
import { evaluate, rowBits, toBench, validate, type Bit } from '../circuit/netlist';
import { design, parseBits, PRESETS, randomBits, setDesign } from './state';
import { c17Diagram } from './diagram';
import { h, note, panelIntro, rawData, threatModel, verdict } from './dom';

const INPUT_NAMES = ['N1', 'N2', 'N3', 'N6', 'N7'];

export function renderLockPanel(root: HTMLElement): void {
  const d0 = design();
  const wires = h('input', { id: 'lk-wires', class: 'mono-input wide', type: 'text', value: d0.wires, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'lk-wires-help' }) as HTMLInputElement;
  const key = h('input', { id: 'lk-key', class: 'mono-input', type: 'text', value: d0.key.join(''), size: 10, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'lk-key-help' }) as HTMLInputElement;
  const trial = h('input', { id: 'lk-trial', class: 'mono-input', type: 'text', value: '', size: 10, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'lk-trial-help' }) as HTMLInputElement;
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'lk-run' }, 'Lock the circuit');
  const rnd = h('button', { type: 'button', class: 'btn btn-ghost', id: 'lk-random' }, 'Draw a random key');
  const presets = PRESETS.map((p) => h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'data-preset': p.id }, p.label));
  const out = h('div', { id: 'lk-out', 'aria-live': 'polite' });

  const defaultTrial = (k: readonly Bit[]): string => k.map((b, i) => (i === 0 ? 1 - b : b)).join('');
  trial.value = defaultTrial(d0.key);

  function render(): void {
    const n = wires.value.split(',').map((s) => s.trim()).filter(Boolean).length;
    const k = parseBits(key.value, n);
    if (!k) {
      key.setAttribute('aria-invalid', 'true');
      out.replaceChildren(verdict('fail', `KEY REFUSED — ${n} key gate${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} exactly ${n} bits, each 0 or 1 (K0 first).`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused');
      return;
    }
    key.removeAttribute('aria-invalid');
    let d;
    try {
      d = setDesign(wires.value, k);
      wires.removeAttribute('aria-invalid');
    } catch (e) {
      if (!(e instanceof PlacementError)) throw e;
      wires.setAttribute('aria-invalid', 'true');
      out.replaceChildren(verdict('fail', `PLACEMENT REFUSED — ${e.message}`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused');
      return;
    }
    const L = d.locked;
    if (L.specs.length === 0) {
      out.replaceChildren(
        c17Diagram([], 'c17 with no key gates: six NAND gates, inputs N1, N2, N3, N6 and N7, outputs N22 and N23.'),
        verdict('alarm', 'NOTHING TO LOCK — with no key gates the netlist is c17 itself: anyone who has it has the design, and there is nothing to attack.'),
      );
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'nothing');
      return;
    }
    let tk = parseBits(trial.value, L.key.length);
    if (!tk) {
      tk = parseBits(defaultTrial(L.key), L.key.length)!;
      trial.value = tk.join('');
    }
    const order = validate(L.netlist);
    const oo = validate(C17);
    const rows = Array.from({ length: 32 }, (_, r) => {
      const x = rowBits(r, 5);
      const original = evaluate(C17, x, [], oo).join('');
      const inserted = evaluate(L.netlist, x, L.key, order).join('');
      const tried = evaluate(L.netlist, x, tk!, order).join('');
      return { row: r, x: x.join(''), original, inserted, tried, differs: tried !== original };
    });
    const insertedOk = rows.every((r) => r.inserted === r.original);
    const differ = rows.filter((r) => r.differs).length;
    const label = `c17 with ${L.specs.length} key gate${L.specs.length === 1 ? '' : 's'}: ${L.specs.map((s, i) => `K${i}, ${s.bit ? 'XNOR' : 'XOR'}, on ${placementLabel(s)}`).join('; ')}.`;
    out.replaceChildren(
      c17Diagram(L.specs, label),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'The key gates', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'lk-gates' },
          h('caption', { class: 'sr-caption' }, 'Each key gate, the wire it sits on, its type and the inserted key bit'),
          h('thead', {}, h('tr', {}, ...['Key input', 'Wire', 'Placement', 'Gate type', 'Inserted bit'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...L.specs.map((s, i) => h('tr', { 'data-key': String(i) },
            h('th', { scope: 'row' }, `K${i}`),
            h('td', {}, h('code', {}, placementLabel(s))),
            h('td', {}, s.branch ? `branch: only ${s.branch} sees it` : 'stem: every reader sees it'),
            h('td', {}, s.bit ? 'XNOR' : 'XOR'),
            h('td', { class: 'num' }, String(s.bit)),
          ))),
        ),
      ),
      insertedOk
        ? verdict('pass', `WITH THE INSERTED KEY ${L.key.join('')}: the locked netlist computes c17 on all 32 inputs.`)
        : verdict('fail', 'WITH THE INSERTED KEY the locked netlist does NOT compute c17.'),
      h('p', { class: 'result-line', id: 'lk-differ', 'data-differ': String(differ) }, h('strong', {}, `Trial key ${tk.join('')}: `), `${differ} of 32 rows differ from c17.`, differ === 0 ? ' This key is functionally correct too.' : ''),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Truth table: original, inserted key, trial key', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table truth', id: 'lk-table' },
          h('caption', { class: 'sr-caption' }, 'All 32 input rows: the original c17 outputs, the locked netlist with the inserted key, and with the trial key'),
          h('thead', {}, h('tr', {}, ...['Row', `${INPUT_NAMES.join(' ')}`, 'c17: N22 N23', 'Inserted key', 'Trial key', 'Trial differs?'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...rows.map((r) => h('tr', { 'data-row': String(r.row), 'data-differs': String(r.differs), class: r.differs ? 'row-bad' : '' },
            h('th', { scope: 'row', class: 'num' }, String(r.row)),
            h('td', {}, h('code', {}, r.x)),
            h('td', {}, h('code', {}, r.original)),
            h('td', {}, h('code', {}, r.inserted)),
            h('td', {}, h('code', {}, r.tried)),
            h('td', {}, r.differs ? '✕ differs' : '✓ same'),
          ))),
        ),
      ),
      rawData('lk-raw', 'The placements, keys, locked netlist and truth table as data', {
        placements: L.specs.map((s) => ({ net: s.net, branch: s.branch ?? null, type: s.bit ? 'XNOR' : 'XOR' })),
        insertedKey: L.key.join(''),
        trialKey: tk.join(''),
        lockedBench: toBench(L.netlist),
        rows,
      }),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', insertedOk ? 'locked' : 'broken');
  }

  run.addEventListener('click', render);
  rnd.addEventListener('click', () => {
    const n = wires.value.split(',').map((s) => s.trim()).filter(Boolean).length;
    key.value = randomBits(n).join('');
    trial.value = '';
    render();
  });
  presets.forEach((b, i) =>
    b.addEventListener('click', () => {
      const p = PRESETS[i];
      wires.value = p.wires;
      const n = p.wires.split(',').map((s) => s.trim()).filter(Boolean).length;
      key.value = p.key ?? randomBits(n).join('');
      trial.value = '';
      render();
    }),
  );

  root.replaceChildren(
    panelIntro(
      'c17 and its key gates',
      'c17 is the smallest circuit in the ISCAS-85 benchmark set: five inputs, two outputs and six NAND gates. Here you lock it. Each key gate is an XOR or XNOR spliced into a wire, with one new key input. With the right key bit it passes the wire through unchanged; with the wrong one it inverts the wire, and the error spreads to the outputs.',
      'Write the wires to lock, up to eight, separated by commas. A net name (N11) locks its stem: every gate that reads N11 sees the key gate. A branch (N11>N19) locks only the wire from N11 into gate N19. The same wire twice puts two key gates in series. The designer picks each gate’s type from the key: XOR for a 0, XNOR for a 1.',
    ),
    h(
      'fieldset',
      { class: 'controls' },
      h('legend', {}, 'Where the key gates go'),
      h('div', { class: 'control' }, h('label', { for: 'lk-wires' }, 'Wires to lock'), wires, h('p', { class: 'help', id: 'lk-wires-help' }, 'Nets: N1 N2 N3 N6 N7 N10 N11 N16 N19 N22 N23. Branches: N3>N10, N3>N11, N11>N16, N11>N19, N16>N22, N16>N23.')),
      h('div', { class: 'action-row', role: 'group', 'aria-label': 'Preset placements' }, ...presets),
      h('div', { class: 'control' }, h('label', { for: 'lk-key' }, 'Inserted key (K0 first)'), key, h('p', { class: 'help', id: 'lk-key-help' }, 'The designer’s secret. It decides each gate’s type. One bit per key gate.')),
      h('div', { class: 'control' }, h('label', { for: 'lk-trial' }, 'A trial key to compare'), trial, h('p', { class: 'help', id: 'lk-trial-help' }, 'Any key of the same length. The table marks every row where it gives a different output.')),
      h('div', { class: 'action-row' }, run, rnd),
    ),
    out,
    note('caveat', 'Here the gate type gives each bit away: XOR means 0, XNOR means 1. Real designs hide this by pairing key gates with inverters that synthesis then merges into the neighbouring logic (EPIC §4; Anti-SAT §4.1). The SAT attack in exhibit 03 never reads gate types, so it works either way — and the Challenge’s netlists hide them properly.'),
    h('details', { class: 'disclosure' }, h('summary', {}, 'The c17 netlist in .bench form'), h('pre', { class: 'listing', tabindex: '0', role: 'region', 'aria-label': 'The c17 netlist' }, C17_BENCH)),
    threatModel({
      attacker: 'A foundry that holds the locked netlist — every gate, including the key gates.',
      access: 'The netlist only. This exhibit is the designer’s view; the attacker’s tools arrive in exhibit 03.',
      trusted: 'The designer, who chose the key and keeps it; the key is loaded into each chip after manufacture.',
      success: 'The foundry builds working chips without the designer’s key.',
      notShown: 'How good a lock this is. A wrong key’s error count says nothing about how hard the key is to find.',
    }),
  );
  render();
}
