import { h, panelIntro } from './dom';

export function renderLimitsPanel(root: HTMLElement): void {
  root.replaceChildren(
    panelIntro(
      'Honest limits',
      'The exhibits run real attacks on a real, tiny circuit. Here is what they do not show, and what two papers say about the ground the whole field stands on.',
    ),
    h('h3', {}, 'Removal: the block is the weak point'),
    h(
      'p',
      {},
      'Yasin, Mazumdar, Sinanoglu and Rajendran, in “Removal Attacks on Logic Locking and Camouflaging Techniques”, point out that the SAT-resistant schemes leave structural traces. Their signal probability skew attack finds the Anti-SAT block from the netlist alone — no working chip needed — by the skews of its AND and NAND, and removes it; they report this within minutes. SARLock keeps the original circuit intact beside its comparator and mask, so removing that protection logic gives the original back. Exhibit 05 runs a simplified, exact version of the skew attack on c17.',
    ),
    h('h3', {}, 'The attacker the literature did not model'),
    h(
      'p',
      {},
      'Engels, Hoffmann and Paar, in “The End of Logic Locking? A Critical View on the Security of Logic Locking” (IACR ePrint 2019/796), argue that the usual attacker model — a foundry limited to the netlist and input/output queries — is too weak for the very adversary locking is meant to stop. A foundry has failure-analysis labs and the layout itself. They describe two invasive attack vectors: probing the key register of an activated chip, which holds a static value, and minimal changes to the lithographic masks that tie chosen signals to a constant. With case studies, they conclude that no scheme they examined, with or without a key preprocessor, achieves the intended protection against piracy by a malicious foundry, and that there are strong indications locking ',
      h('q', {}, 'will most likely never be secure against a determined malicious foundry'),
      '.',
    ),
    h('p', {}, 'That paper is about the attacker model, not about the SAT attack. This lab stays inside the older model — netlist plus oracle — because that is where the SAT attack lives; it does not show probing or mask edits.'),
    h('h3', {}, 'What this lab is not'),
    h(
      'ul',
      { class: 'plain-list', role: 'list', id: 'lm-nongoals' },
      h('li', { role: 'listitem' }, h('strong', {}, 'Not a real netlist. '), 'c17 has six gates and 32 input patterns, and the key spaces here have at most 1,024 keys. How many DIPs a large design needs, and how long each solver call takes, is a research question; the papers measure it on larger benchmark circuits, and this page does not.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'Not camouflaging. '), 'Gates whose function is hidden in the layout are a related idea with their own attacks.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'Not sequential or scan-chain locking. '), 'Every circuit here is combinational, and the oracle is its input and output pins.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'Not a statement about any commercial tool. '), 'Nothing here says anything about any EDA product or any shipped chip.'),
      h('li', { role: 'listitem' }, h('strong', {}, 'Not production code. '), 'A teaching demo: the solver, the netlists and the attacks are written to be read.'),
    ),
    h('h3', {}, 'Shaped, not built'),
    h(
      'ul',
      { class: 'plain-list', role: 'list', id: 'lm-seams' },
      h('li', { role: 'listitem' }, 'A scan-chain oracle for sequential locking would implement the same Oracle interface as the activated chip (src/attack/oracle.ts). Not built here.'),
      h('li', { role: 'listitem' }, 'Other blocks, such as CAS-Lock, would implement the same Countermeasure interface as SARLock and Anti-SAT (src/attack/countermeasure.ts). Not built here.'),
    ),
  );
}
