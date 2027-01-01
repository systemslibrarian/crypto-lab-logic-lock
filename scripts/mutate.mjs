#!/usr/bin/env node
/*
 * Mutation runner (§4.1c). Every mutation is a CONCRETE PATCH — file, an anchor
 * that must occur exactly once, its replacement — never a sentence. A KILL is
 * defined by four rules, all enforced here:
 *   1. the owning test PASSED unmutated, in this same run;
 *   2. the patch actually CHANGED the file (anchor found exactly once);
 *   3. the run served the MUTATED code — the built bundle's hash moved;
 *   4. a patch that does not compile is DOES NOT BUILD, never a kill.
 * A red run whose output is a build error, a server that never started or a
 * refused connection is classified, not counted. Playwright runs with CI=1 so
 * `reuseExistingServer` is off and no stale server can answer.
 *
 * The records in mutations/observed.json are written by this script from what
 * it ran. Nothing in that file is typed by hand.
 *
 * Usage: node scripts/mutate.mjs            all mutations
 *        node scripts/mutate.mjs M03 M07    selected ids
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

// Both runners treat the name as a REGULAR EXPRESSION. An unescaped "[00]" in a
// test name once matched nothing, ran zero tests and passed — the §4.1e hazard —
// so names are escaped here AND every owner run must report a nonzero count.
const re = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT = (name) => `npx vitest run -t ${JSON.stringify(re(name))}`;
// --retries=0: a retry that passes on a lucky draw would read as a survivor.
const CLAIM = (name) => `npx playwright test --project=claims --retries=0 -g ${JSON.stringify(re(name))}`;
const A11Y = `npx playwright test --project=a11y --retries=0 -g "dark theme$"`;

export const MUTATIONS = [
  {
    id: 'M01', what: 'the miter compares the first output only (brief E1)',
    file: 'src/attack/satattack.ts',
    anchor: '    cnf.add(-this.act, ...diffs);',
    replace: '    cnf.add(-this.act, diffs[0]);',
    owner: UNIT('SAT attack on twelve curated placements of six key gates'),
  },
  {
    id: 'M02', what: 'the chip’s answer constrains K1 only (brief E2)',
    file: 'src/attack/satattack.ts',
    anchor: '    for (const keyVars of [this.k1, this.k2]) {',
    replace: '    for (const keyVars of [this.k1]) {',
    owner: UNIT('SAT attack on twelve curated placements of six key gates'),
  },
  {
    id: 'M03', what: 'an XNOR gate evaluates as an XOR (brief E3)',
    file: 'src/circuit/netlist.ts',
    anchor: "      return (1 - (v.reduce<number>((a, b) => a ^ b, 0) & 1)) as Bit;",
    replace: "      return (v.reduce<number>((a, b) => a ^ b, 0) & 1) as Bit;",
    owner: UNIT('XOR key gate passes at 0, XNOR at 1'),
  },
  {
    id: 'M04', what: 'the Tseitin encoding of NAND loses its long clause (brief E4)',
    file: 'src/sat/cnf.ts',
    anchor: '      cnf.add(o, ...ins.map((a) => -a));',
    replace: "      if (type === 'AND') cnf.add(o, ...ins.map((a) => -a));",
    owner: UNIT('each gate encoding has exactly the gate truth table'),
  },
  {
    id: 'M05', what: '“recovered” means bitwise equal to the inserted key (brief E5)',
    file: 'src/attack/recover.ts',
    anchor: '  const functionallyCorrect = agree === total;',
    replace: '  const functionallyCorrect = bitwiseEqual;',
    owner: CLAIM('the negative claim: two cancelling XNOR key gates pass every check'),
  },
  {
    id: 'M06', what: 'the DIP is used without re-evaluating it on the circuit (brief E6)',
    file: 'src/attack/satattack.ts',
    anchor: "    if (y1.join('') === y2.join('')) {",
    replace: "    if (y1.join('') === y2.join('') && iteration < 0) {",
    owner: UNIT('a solver whose input does not distinguish the keys on the circuit is refused'),
  },
  {
    id: 'M07', what: 'a stem key gate on an output net does not drive the output pin',
    file: 'src/circuit/lock.ts',
    anchor: '      outputs = outputs.map((o) => (o === s.net ? name : o));',
    replace: '      outputs = outputs.map((o) => o);',
    owner: UNIT('stem and branch: a stem key gate reaches every reader'),
  },
  {
    id: 'M08', what: 'the key-space count never rules out key 0 (shown on the page)',
    file: 'src/attack/satattack.ts',
    anchor: "        if (c && this.tables![i][row] !== want) {",
    replace: "        if (c && this.tables![i][row] !== want && i > 0) {",
    owner: CLAIM('the SAT attack: every DIP re-derived'),
  },
  {
    id: 'M09', what: 'SARLock’s mask ignores the correct key',
    file: 'src/attack/countermeasure.ts',
    anchor: "    g.push({ out: 'mask', type: 'NAND', ins: keys.map((k, i) => (ks[i] ? k : `!${k}`)), role: 'block' });",
    replace: "    g.push({ out: 'mask', type: 'NAND', ins: keys.map((k) => k), role: 'block' });",
    owner: UNIT('SARLock: each wrong key corrupts exactly its own comparator pattern'),
  },
  {
    id: 'M10', what: 'Anti-SAT’s second block is g, not its complement',
    file: 'src/attack/countermeasure.ts',
    anchor: "    g.push({ out: 'B2', type: 'NAND',",
    replace: "    g.push({ out: 'B2', type: 'AND',",
    owner: CLAIM('point functions: SARLock and Anti-SAT need 2^n − 1 and 2^n DIPs'),
  },
  {
    id: 'M11', what: 'the skew attack picks the smallest skew difference',
    file: 'src/attack/countermeasure.ts',
    anchor: '    .sort((a, b) => b.ads - a.ads || a.gate.localeCompare(b.gate));',
    replace: '    .sort((a, b) => a.ads - b.ads || a.gate.localeCompare(b.gate));',
    owner: CLAIM('removal: the netlist with the block stripped is c17 on 32 of 32 rows'),
  },
  {
    id: 'M13', what: 'negative-claim statement removed from the fixture (§4.1d bite, assertion 3)',
    file: 'src/ui/recoverPanel.ts',
    anchor: "      c.verdict === 'correct-not-inserted'\n        ? h('div', { class: 'negative-claim'",
    replace: "      c.verdict === 'correct-not-inserted' && c.agree < 0\n        ? h('div', { class: 'negative-claim'",
    owner: CLAIM('the negative claim: two cancelling XNOR key gates pass every check'),
  },
  {
    id: 'M14', what: 'a check inside the fixture broken: answers compared wrongly (§4.1d bite, assertion 2)',
    file: 'src/ui/recoverPanel.ts',
    anchor: "evaluate(L.netlist, st.dip, rec).join('') === st.oracle.join(''));",
    replace: "evaluate(L.netlist, st.dip, rec).join('') !== st.oracle.join(''));",
    owner: CLAIM('the negative claim: two cancelling XNOR key gates pass every check'),
  },
  {
    id: 'M15', what: 'the designer picks XOR for a 1 and XNOR for a 0',
    file: 'src/circuit/lock.ts',
    anchor: "    type: specs[i].bit === 0 ? 'XOR' : 'XNOR',",
    replace: "    type: specs[i].bit === 1 ? 'XOR' : 'XNOR',",
    owner: CLAIM('c17 and its key gates: the inserted key computes c17 on all 32 rows'),
  },
  {
    id: 'M16', what: 'an UNSAT final formula is reported as a finished attack',
    file: 'src/attack/satattack.ts',
    anchor: "    else if (r.status === 'unsat') this.status = 'inconsistent';",
    replace: "    else if (r.status === 'unsat') this.status = 'done';",
    owner: UNIT('a tampered oracle that is not a fixed function'),
  },
  {
    id: 'M17', what: 'the iteration budget is ignored',
    file: 'src/attack/satattack.ts',
    anchor: '    if (this.stepsDone.length >= this.maxIterations || this.now() > this.deadline) {',
    replace: '    if (this.stepsDone.length >= this.maxIterations + 100 || this.now() > this.deadline) {',
    owner: CLAIM('fail-closed: a tampered chip gives UNSAT and no key'),
  },
  {
    id: 'M18', what: 'the solver misses conflicts during unit propagation',
    file: 'src/sat/solver.ts',
    anchor: '        if (litVal(c[0]) === -1) return c;',
    replace: '        if (litVal(c[0]) === -1 && c.length < 0) return c;',
    owner: UNIT('CDCL agrees with brute force on 400 random 3-CNFs'),
  },
  {
    id: 'M19', what: 'the trial key’s differing-row count is off by one (display)',
    file: 'src/ui/lockPanel.ts',
    anchor: '    const differ = rows.filter((r) => r.differs).length;',
    replace: '    const differ = rows.filter((r) => r.differs).length + 1;',
    owner: CLAIM('c17 and its key gates: the inserted key computes c17 on all 32 rows'),
  },
  {
    id: 'M12', what: 'gate bite: muted text token darkened below 4.5:1',
    file: 'src/style.css',
    anchor: '--text-dim: #b3bdc8;',
    replace: '--text-dim: #4a525c;',
    owner: A11Y,
  },
  {
    id: 'M20', what: 'review L2: the budget status wears the finished label',
    file: 'src/ui/status.ts',
    anchor: "  budget: 'Inconclusive: the budget ran out',",
    replace: "  budget: 'Finished: a functionally equivalent key',",
    owner: CLAIM('review L2: every attack status has its own label, announced once'),
  },
  {
    id: 'M21', what: 'review L2: the inconclusive sentence dropped (a timeout read as a result)',
    file: 'src/ui/status.ts',
    anchor: "export const INCONCLUSIVE = 'This is not a result, and not evidence that the lock is safe: no key is reported.';",
    replace: "export const INCONCLUSIVE = 'No key is reported.';",
    owner: CLAIM('review L2: every attack status has its own label, announced once'),
  },
  {
    id: 'M22', what: 'review L2: verdicts no longer name their status',
    file: 'src/ui/status.ts',
    anchor: "  v.setAttribute('data-status', status);\n",
    replace: '',
    owner: CLAIM('review L2: every attack status has its own label, announced once'),
  },
  {
    id: 'M23', what: 'review L3: behaviours counted among the correct keys only',
    file: 'src/circuit/tiny.ts',
    anchor: '  return { design, keys, classes: new Set(keys.map((k) => k.outputs)).size };',
    replace: '  return { design, keys, classes: new Set(keys.filter((k) => k.correct).map((k) => k.outputs)).size };',
    owner: CLAIM('review L1 and L3: the scope line beside every count'),
  },
  {
    id: 'M24', what: 'review L3: the example’s second key gate evaluated as XOR',
    file: 'src/circuit/tiny.ts',
    anchor: "    { out: 'Y', type: 'XNOR', ins: ['t', 'K1'], role: 'key' },",
    replace: "    { out: 'Y', type: 'XOR', ins: ['t', 'K1'], role: 'key' },",
    owner: UNIT('review L3: four keys, two behaviours'),
  },
  {
    id: 'M25', what: 'review L1: the scope line dropped from the attack exhibit',
    file: 'src/ui/attackPanel.ts',
    anchor: "    scopeLine('at-scope'),",
    replace: "    scopeLine('at-scope-gone'),",
    owner: CLAIM('review L1 and L3: the scope line beside every count'),
  },
];

// Vitest colours its summary even through a pipe, and the colour codes sit between
// "Tests" and the count. Strip them here, before anything parses the output.
const sh = (cmd) => {
  try {
    return { ok: true, out: stripVTControlCharacters(execSync(cmd, { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CI: '1' }, maxBuffer: 64 << 20 })) };
  } catch (e) {
    return { ok: false, out: stripVTControlCharacters(`${e.stdout ?? ''}${e.stderr ?? ''}`) };
  }
};
const bundleHash = () => {
  const dir = join('dist', 'assets');
  const h = createHash('md5');
  for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest('hex');
};
/** Tests actually executed, from the runner's own summary line; 0 means the run proved nothing. */
const testsRan = (out) => {
  const v = /Tests\s+(?:\d+ failed \| )?(\d+) passed/.exec(out) ?? /Tests\s+(\d+) failed/.exec(out);
  const p = /(\d+) passed \(/.exec(out) ?? /(\d+) failed/.exec(out);
  return Number((v ?? p)?.[1] ?? 0);
};
const INFRA = /webServer|ECONNREFUSED|was not able to start|Error: Cannot find module|error TS\d+/;

const wanted = process.argv.slice(2);
const list = wanted.length ? MUTATIONS.filter((m) => wanted.includes(m.id)) : MUTATIONS;

const build0 = sh('npm run build');
if (!build0.ok) throw new Error('baseline build fails; refusing to mutate');
const baseHash = bundleHash();
const ownerBaseline = new Map();
for (const owner of new Set(list.map((m) => m.owner))) {
  const r = sh(owner);
  const n = testsRan(r.out);
  ownerBaseline.set(owner, r.ok && n > 0);
  console.log(`baseline ${r.ok ? 'PASS' : 'FAIL'} (${n} test${n === 1 ? '' : 's'})  ${owner}`);
}

const records = [];
for (const m of list) {
  const src = readFileSync(m.file, 'utf8');
  const count = src.split(m.anchor).length - 1;
  const rec = { id: m.id, what: m.what, file: m.file, owner: m.owner, ownerPassedUnmutated: ownerBaseline.get(m.owner) };
  if (count !== 1) {
    records.push({ ...rec, result: `ANCHOR FOUND ${count} TIMES` });
    console.log(`${m.id} ANCHOR FOUND ${count} TIMES`);
    continue;
  }
  let mutated = src.replace(m.anchor, m.replace);
  if (m.prelude) mutated = mutated.replace(m.prelude.anchor, m.prelude.replace);
  writeFileSync(m.file, mutated);
  try {
    const b = sh('npm run build');
    if (!b.ok) {
      records.push({ ...rec, result: 'DOES NOT BUILD' });
      console.log(`${m.id} DOES NOT BUILD`);
      continue;
    }
    const h = bundleHash();
    const t = sh(m.owner);
    const infra = !t.ok && INFRA.test(t.out);
    const killed = rec.ownerPassedUnmutated && h !== baseHash && !t.ok && !infra;
    const result = killed ? 'KILLED' : infra ? 'INCONCLUSIVE (infrastructure failure)' : h === baseHash ? 'INCONCLUSIVE (bundle unchanged)' : 'SURVIVED';
    const failLine = t.out.split('\n').find((l) => /✘|FAIL|AssertionError|Expected|expect\(/.test(l)) ?? '';
    records.push({ ...rec, bundleHashChanged: h !== baseHash, ownerFailedMutated: !t.ok, result, evidence: failLine.trim().slice(0, 240) });
    console.log(`${m.id} ${result}  ${m.what}`);
  } finally {
    writeFileSync(m.file, src);
  }
}
const restored = sh('npm run build');
const restoredHash = restored.ok ? bundleHash() : 'BUILD FAILED';
const summary = {
  ranAt: new Date().toISOString(),
  baselineBundle: baseHash,
  restoredBundleMatches: restoredHash === baseHash,
  killed: records.filter((r) => r.result === 'KILLED').length,
  total: records.length,
  records,
};
mkdirSync('mutations', { recursive: true });
if (!wanted.length) writeFileSync('mutations/observed.json', JSON.stringify(summary, null, 2) + '\n');
console.log(`\n${summary.killed}/${summary.total} killed; restored bundle matches baseline: ${summary.restoredBundleMatches}`);
if (summary.killed !== summary.total || !summary.restoredBundleMatches) process.exit(1);
