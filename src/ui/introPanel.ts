import { C17 } from '../circuit/c17';
import { truthTable } from '../circuit/netlist';
import { TINY_INSERTED, tinyExample } from '../circuit/tiny';
import { h, panelIntro, threatModel } from './dom';

export function renderIntroPanel(root: HTMLElement): void {
  const tt = truthTable(C17, []);
  const ex = tinyExample();
  const correct = ex.keys.filter((k) => k.correct).map((k) => k.key);
  root.replaceChildren(
    panelIntro(
      'What logic locking is',
      'A chip company designs a circuit but does not build it: a foundry on the other side of the world does. The foundry receives the full design. Nothing stops it from making extra chips and selling them, or selling the design itself.',
      'Logic locking adds key gates to the design, so that the circuit only computes the right function when the right key is loaded. The designer keeps the key and loads it into each chip after it comes back from the foundry — “activating” it. A chip without the key, or a copy of the design without the key, is supposed to be useless.',
    ),
    h(
      'ol',
      { class: 'roles', role: 'list', id: 'wh-roles' },
      h('li', { role: 'listitem' }, h('strong', {}, 'The design house. '), 'Writes the circuit, inserts the key gates, picks the key and never sends it out.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'The foundry. '), 'Receives the locked netlist — every gate, key gates included — and makes the chips. It is the adversary here.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'The activated chip. '), 'A finished chip with the key loaded, sold on the open market. Anyone, the foundry included, can buy one and try inputs on it.'),
    ),
    h('h3', {}, 'Five words first'),
    h('dl', { class: 'readout glossary', id: 'wh-glossary' },
      h('dt', {}, 'Netlist'), h('dd', {}, 'The list of every gate in a circuit and the wires between them: the design file the foundry receives.'),
      h('dt', {}, 'Gate'), h('dd', {}, 'One small Boolean function, such as NAND or XOR, on one or two wires.'),
      h('dt', {}, 'Input'), h('dd', {}, 'A wire the outside world drives: a pin of the chip.'),
      h('dt', {}, 'Key'), h('dd', {}, 'Extra inputs that only the designer sets, one bit per key gate, loaded when the chip is activated.'),
      h('dt', {}, 'Output'), h('dd', {}, 'A wire the outside world reads. Two circuits are equivalent when every input gives the same outputs.')),
    h('h3', {}, 'Equivalent is not identical: a four-key example'),
    h('p', {}, 'One NAND gate, locked with two key gates: w = NAND(A, B), then t = XOR(w, K0), then Y = XNOR(t, K1). The designer inserts the key ', h('code', {}, TINY_INSERTED), '. Here is what every key makes the circuit compute:'),
    h(
      'div',
      { class: 'table-wrap', role: 'region', 'aria-label': 'Every key of the four-key example', tabindex: '0' },
      h(
        'table',
        { class: 'compare-table truth', id: 'wh-tiny' },
        h('caption', { class: 'sr-caption' }, 'Output Y for each input A B under each key, and the design’s own NAND'),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'A B'), h('th', { scope: 'col' }, 'Design: NAND'), ...ex.keys.map((k) => h('th', { scope: 'col' }, `Key ${k.key}`)))),
        h('tbody', {},
          ...[0, 1, 2, 3].map((r) => h('tr', {},
            h('th', { scope: 'row' }, h('code', {}, r.toString(2).padStart(2, '0'))),
            h('td', {}, h('code', {}, ex.design[r])),
            ...ex.keys.map((k) => h('td', { 'data-key': k.key }, h('code', {}, k.outputs[r]))))),
          h('tr', {}, h('th', { scope: 'row' }, 'Same as the design?'), h('td', {}, '—'),
            ...ex.keys.map((k) => h('td', { 'data-correct': String(k.correct) }, k.correct ? '✓ yes' : '✕ no')))),
      ),
    ),
    h('p', { id: 'wh-tiny-count' }, `Key space: ${ex.keys.length} keys. Behaviours (equivalence classes): ${ex.classes}. The keys ${correct.join(' and ')} both compute NAND, so no input, and so no question to a working chip, can tell them apart. An attack that only watches inputs and outputs can find the class, not the inserted key. The SAT attack in exhibit 03 counts both numbers as it runs: keys left, and behaviours left.`),
    h('p', {}, 'The lab locks the smallest benchmark circuit there is, ISCAS-85 c17, and then plays the foundry: with the locked netlist and one activated chip, a SAT solver recovers a key that works (exhibits 02 to 04). Exhibit 05 adds the countermeasures that made that attack slow, and removes them again; exhibit 06 says what none of this settles.'),
    h(
      'details',
      { class: 'disclosure', id: 'wh-c17' },
      h('summary', {}, 'The circuit the lab locks: c17’s 32-row truth table'),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'The c17 truth table', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table truth' },
          h('caption', { class: 'sr-caption' }, 'c17: each row’s inputs N1 N2 N3 N6 N7 and outputs N22 N23'),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Row'), h('th', { scope: 'col' }, 'N1 N2 N3 N6 N7'), h('th', { scope: 'col' }, 'N22 N23'))),
          h('tbody', {}, ...tt.map((y, r) => h('tr', {}, h('th', { scope: 'row', class: 'num' }, String(r)), h('td', {}, h('code', {}, r.toString(2).padStart(5, '0'))), h('td', {}, h('code', {}, y))))),
        ),
      ),
    ),
    threatModel({
      attacker: 'A foundry that holds the locked netlist and can buy activated chips.',
      access: 'Every gate of the netlist; the input and output pins of one working chip.',
      trusted: 'The design house and the key it keeps; the activation step after manufacture.',
      success: 'Working chips, or a working design, without the designer’s permission.',
      notShown: 'Camouflaging, scan-chain and sequential locking, invasive probing of a chip, and any real netlist beyond toy size — see exhibit 06.',
    }),
  );
}
