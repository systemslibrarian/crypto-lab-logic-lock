import { C17 } from '../circuit/c17';
import { truthTable } from '../circuit/netlist';
import { h, panelIntro, threatModel } from './dom';

export function renderIntroPanel(root: HTMLElement): void {
  const tt = truthTable(C17, []);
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
