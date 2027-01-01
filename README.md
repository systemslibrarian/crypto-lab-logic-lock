# Logic Lock

**XOR/XNOR key gates · SAT attack · distinguishing inputs**

Browser-based logic locking — XOR/XNOR key gates, the oracle-guided SAT attack, SARLock and Anti-SAT side by side on the ISCAS-85 c17 circuit, with a CDCL solver finding distinguishing inputs live, the key space pruned each iteration, and a recovered key that unlocks the chip without being the one the designer inserted

## What It Is

A chip designer sends the whole design to a foundry it does not control. Logic locking (Roy, Koushanfar and Markov, 2008) adds key gates — XORs and XNORs spliced into wires — so the circuit only computes the right function when the right key is loaded, and the designer loads the key into each chip after manufacture. The threat is the foundry: it has the locked netlist, and it can buy an activated chip and apply any input to it.

Subramanyan, Ray and Malik (2015) showed that this is enough. Two copies of the locked circuit with keys K1 and K2 and a shared input go to a SAT solver, which is asked for an input on which they differ — a distinguishing input pattern (DIP). The chip's answer on it becomes a constraint on both keys, and the loop repeats until no DIP is left. Any key the solver still allows then computes the right function.

This lab runs all of that in the page, on c17 (five inputs, six NAND gates, two outputs). Real: the netlists and their evaluation, the Tseitin encoding, a CDCL SAT solver written for the lab (`src/sat/solver.ts`), Algorithm 1 with every DIP re-checked on the circuit, key-space counts by enumeration, SARLock and Anti-SAT blocks, and an exact signal-probability-skew removal. Modelled: the foundry and the chip — the chip is the locked netlist evaluated with the key, behind an interface that offers `query` alone. **Not production software — a teaching demo.**

Security model: the attacker holds the locked netlist and one activated chip (input and output pins only). Exhibit 06 explains why that model is itself disputed.

## Exhibits

1. **What locking is** — the design house, the foundry and the activated chip, in plain language; five words (netlist, gate, input, key, output); a four-key example, one NAND locked with an XOR and an XNOR key gate, where keys 01 (inserted) and 10 compute the same function: four keys, two behaviours, computed before any solver statistic; c17's truth table.
2. **c17 and its key gates** — lock up to eight wires (a net's stem, or one branch `N11>N19`); the gate diagram marks each key gate by shape and label; the truth table with the inserted key equals c17, and a trial key's wrong rows are counted.
3. **The SAT attack, one iteration at a time** — each DIP, the two keys, their outputs re-evaluated on the circuit, the chip's answer side by side, and the key space (≤ 8 key bits) with every ruled-out key crossed; a tampered-chip control and an iteration budget. Every run ends in exactly one labelled status: in progress, finished (a functionally equivalent key, not necessarily the inserted one), inconsistent, inconclusive (the budget ran out: not a result, and not evidence the lock is safe), or nothing to attack.
4. **The recovered key** — four checks on the run, equivalence with c17 on all 32 inputs, and the key bit by bit against the inserted one. The negative-claim fixture: two XNOR key gates on N16.
5. **Point functions** — SARLock and Anti-SAT on n = 2…5 comparator inputs: DIPs against the construction's 2ⁿ − 1 and 2ⁿ, output corruption against plain XOR locking, and the signal-probability-skew removal that strips the block from the netlist alone.
6. **Honest limits** — removal attacks; the “End of Logic Locking?” critique of the attacker model; what this lab is not.
7. **Challenge** — `def recover(oracle) -> dict:` in Python: play the foundry against secret random circuits.

## When to Use It

- To see exactly what a distinguishing input is and why one working chip is enough to find a key.
- To see why a recovered key can be right without being the designer's key.
- To see what point-function countermeasures buy (queries) and what they cost (corruption, a removable block).
- **Do NOT** use it to judge any real locking scheme, netlist or tool: c17 is a toy, and the attack's cost on real designs is a research question.
- **Do NOT** read “no DIP found here” as “secure”: it means this solver on this circuit, within this budget.
- **Do NOT** read an inconclusive run (the budget ran out) as a safe lock, or a finished run as the designer's key: it is a key with the same function.
- **Do NOT** extrapolate any count here: c17 has 5 inputs and 6 gates and the chip is simulated, so iteration counts, run times and resistance say nothing about production chips, real fabrication processes or obfuscated commercial netlists. Each exhibit with counts says so beside them.

## Live Demo

https://systemslibrarian.github.io/crypto-lab-logic-lock/

Lock c17, step the SAT attack, load the cancelling-key fixture, attack SARLock and Anti-SAT and strip them, and write your own attack in Python.

## What Can Go Wrong

Logic locking hides a circuit's function behind a key so an untrusted foundry cannot use it. If the attacker owns one activated chip to query, a SAT solver can pick inputs that split the remaining keys and recover a functionally correct key in a handful of queries. Point-function blocks make each query rule out almost nothing — and in exchange leave a wrong key nearly right and a block that can be found and removed.

## Real-World Usage

- Roy, Koushanfar and Markov (DATE 2008) proposed combinational locking as part of EPIC, a scheme in which every chip is activated by the holder of the design rights.
- Subramanyan, Ray and Malik (HOST 2015) report that their attack found the correct key for 418 of 441 circuits locked by six published schemes within 10 hours (§I-B).
- Xie and Srivastava (CHES 2016) proposed Anti-SAT; Yasin, Mazumdar, Sinanoglu and Rajendran (IEEE TETC; early access 2017) removed it and SARLock using structural traces.
- Engels, Hoffmann and Paar (IACR ePrint 2019/796) argue that a malicious foundry with invasive capabilities defeats every scheme they examined.

## How to Run Locally

```bash
npm ci
npm run dev          # http://localhost:5173/crypto-lab-logic-lock/
npm test             # unit tests (Vitest)
npm run test:e2e:all # accessibility gate + claims suite (Playwright, builds first, port 4782)
npm run test:python  # native Python kit and shared fixtures
npm run test:mutations
npm run test:student-mutations
```

## Exact encodings

- An input pattern is a row 0…31 with N1 the most significant bit (N1 N2 N3 N6 N7); outputs are N22 N23 in that order. Acceptance check A: the 64-character truth table `0001000100010000111111111111000000010001101110101111111111111010`, SHA-256 `d3346ea8…923d3b5c` over its ASCII bytes.
- Key input i is `K{i}`; a key is written K0 first, and key index i in the key-space map has K0 as its most significant bit.
- An XOR key gate is correct at 0, an XNOR at 1. Stem `N11` locks every reader; branch `N11>N19` locks the wire into N19 only.
- CNF uses DIMACS literals; each gate z = f(…) gets the clauses listed in `src/sat/cnf.ts`. The miter clause is guarded by an activation variable so line 3 and line 9 of Algorithm 1 run on the same clauses.
- SARLock: `flip = AND(AND_i XNOR(I_i, K_i), NAND(literals of K spelling ks))`, XORed into N22. Anti-SAT: `Y = AND(AND_i(I_i ⊕ Kl1_i), NAND_i(I_i ⊕ Kl2_i))`, XORed into N22. Both read the first n inputs.
- The Challenge: input x is an integer whose bit i is input x_i; keys are lists of bits, k0 first.

## Claims and evidence

See [claims.md](claims.md) for the full claim-to-evidence table; the negative claim is:

> The recovered key unlocks this chip's function. It is not necessarily the key the designer inserted — functional equivalence is all the oracle can certify.

Fixture: exhibit 04, “Load two key gates that cancel”. Two XNOR key gates in series on N16, inserted key 11. Every check passes — each DIP distinguishes its keys on the circuit, the recovered key reproduces every chip answer, no DIP is left, and the netlist matches c17 on 32 of 32 inputs — and the recovered key is 00: **FUNCTIONALLY CORRECT — AND NOT THE INSERTED KEY**.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Logic locking, first.** Jarrod A. Roy, Farinaz Koushanfar and Igor L. Markov, “EPIC: Ending Piracy of Integrated Circuits,” 2008 Design, Automation and Test in Europe (DATE), pp. 1069–1074. [doi:10.1109/DATE.2008.4484823](https://doi.org/10.1109/DATE.2008.4484823). What locking is: Proposes locking as one part of a scheme to end piracy of integrated circuits: every chip must be activated with a key that only the holder of the design rights can produce, so a foundry cannot sell extra working chips. c17 and its key gates: Section 4, combinational locking: XOR or XNOR key gates on chosen wires, the gate type picked from the key bit so that the right key leaves the circuit as it was; an XNOR may be replaced by an XOR and an inverter.
- **The SAT attack.** Pramod Subramanyan, Sayak Ray and Sharad Malik, “Evaluating the Security of Logic Encryption Algorithms,” 2015 IEEE International Symposium on Hardware Oriented Security and Trust (HOST), pp. 137–143. [doi:10.1109/HST.2015.7140252](https://doi.org/10.1109/HST.2015.7140252). The SAT attack: Algorithm 1: two copies of the locked circuit with keys K1 and K2 and a shared input, a solver asked for an input on which they differ, and the activated chip’s answer on that input added as a constraint on both keys, until no such input is left. The recovered key: The theorem after Algorithm 1: when the loop ends, the key is in the equivalence class of correct keys. It computes the right function; nothing says it is the inserted key. Challenge: The loop the Challenge asks you to write, with a list of every key in place of the SAT solver: query an input on which two remaining keys disagree, keep the keys that match, stop when they all behave the same.
- **Anti-SAT.** Yang Xie and Ankur Srivastava, “Mitigating SAT Attack on Logic Locking,” Cryptographic Hardware and Embedded Systems – CHES 2016, LNCS 9813, pp. 127–146. [doi:10.1007/978-3-662-53140-2_7](https://doi.org/10.1007/978-3-662-53140-2_7). Point functions: Section 4: the Anti-SAT block, g of X XOR Kl1 AND the complement of g of X XOR Kl2, and Theorem 1, a lower bound on SAT-attack iterations of 2 to the n when g is an n-input AND. Exhibit 05 reaches it exactly.
- **SARLock, and removing the blocks.** Muhammad Yasin, Bodhisatwa Mazumdar, Ozgur Sinanoglu and Jeyavijayan Rajendran, “Removal Attacks on Logic Locking and Camouflaging Techniques,” IEEE Transactions on Emerging Topics in Computing 8(2), 2020 (early access 2017), pp. 517–532. [doi:10.1109/TETC.2017.2740364](https://doi.org/10.1109/TETC.2017.2740364). Point functions: Section 2.5 describes SARLock’s comparator and mask; section 3.3 finds a block’s output gate by the skews of its inputs; section 5.1 explains why SARLock falls to removal: the original circuit is left intact beside the block. Honest limits: SAT-resistant locks leave structural traces: the signal probability skew attack finds and removes the Anti-SAT block from the netlist alone, with no working chip. Challenge: The SARLock construction of the second exercise, and the paper’s point that it can be beaten from the netlist rather than the chip.
- **The attacker model.** Susanne Engels, Max Hoffmann and Christof Paar, “The End of Logic Locking? A Critical View on the Security of Logic Locking,” IACR Cryptology ePrint Archive, Paper 2019/796, 2019. [IACR ePrint 2019/796](https://eprint.iacr.org/2019/796). Honest limits: Argues that the netlist-plus-queries attacker model is too weak for a malicious foundry, which can probe the key register of an activated chip or edit its masks, and that locking will most likely never be secure against such a foundry.

<!-- END GENERATED FURTHER READING -->

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [SAT Break](https://systemslibrarian.github.io/crypto-lab-sat-break/)
- [Glass Box](https://systemslibrarian.github.io/crypto-lab-glass-box/)
- [PUF Gate](https://systemslibrarian.github.io/crypto-lab-puf-gate/)
- [Cold Boot](https://systemslibrarian.github.io/crypto-lab-cold-boot/)

<!-- END GENERATED RELATED DEMOS -->

## Build & Verify

- **Unit tests (Vitest): 45 tests in 10 files** — c17's truth table against the brief's string and SHA-256 (acceptance check A); every gate function; 434 placements of 1–8 key gates unlocked by their inserted key, with a wrong key's rows checked against an independent c17 model; stem and branch semantics; every placement and netlist refusal; each gate's Tseitin clauses against its truth table; the CDCL solver against brute force on 400 random 3-CNFs; the SAT attack on twelve curated placements of six key gates (acceptance check C, judged by the independent model, DIPs ≤ 32); every DIP and every key-space count re-derived; the negative-claim fixture; every fail-closed path (no key gates, an unobservable key gate, a tampered oracle, a budget, a lying solver) and invariant 1; SARLock's 2ⁿ − 1 and Anti-SAT's 2ⁿ DIPs for n = 2…5 (acceptance check D: 15 for n = 4); output corruption; the skew removal against Yasin et al.'s eq. 10; the Challenge game, its exact predictions, its fail-closed paths and its shared fixtures; the reading list; the RNG; and from the 2027-01-01 review, the four-key example by hand and the five status labels, all different.
- **Native Python kit: 16 tests** — the netlists rebuilt from the page's bytes and six of the page's games replayed, the c17 wiring check, the hidden key bits, the worked program and control (including 9 of 16 over all SARLock keys), an oracle that offers `netlist` and `query` and nothing else in a separate process, caught misuse, answers sent as on the page, async programs, the 4-second limit and the `run_game.py` command. Passes on Python 3.13 and 3.14.
- **Claims suite (Playwright): 24 tests** — nine displayed-claim tests that parse each exhibit's published netlist with a parser written in the test and compare against the brief's c17 string (the locked truth tables, every DIP and key-space count, the tampered chip and the budget, retirement and the no-op guard, the negative-claim fixture, the point-function DIP counts and corruption, the removal, every attack status with its own label announced once, and the four-key example and scope lines), the reading section, and the Challenge's identity, exact runs, fail-closed paths, lifecycle, sharing and accessibility states.
- **Accessibility gate (axe-core, WCAG 2.1 A/AA): 4 tests** — every exhibit state above, dark and light, at 1280px and 380px, with the contrast, non-text and reflow oracles in `e2e/`.
- **Maintenance controls: 12 tests** (`tests/maintenance-controls.node.mjs`, run by every build).
- **Mutations:** `scripts/mutate.mjs` 25 of 25 killed (six from the 2027-01-01 review: the budget wearing the finished label, the inconclusive sentence cut, the status attribute dropped, behaviours counted among correct keys, the example's XNOR as XOR, the scope line dropped), including the six in brief acceptance check E (`mutations/observed.json`); `mutations/check-student-challenge.mjs` 11 of 11 killed (`docs/evidence/student-challenge-mutations.json`).
- **Size budget:** initial JS and CSS, and each deferred Challenge chunk, under `scripts/size-budget.mjs` limits.

## Challenge and Python kit

The final tab uses the shared Challenge component and self-hosted Pyodide. You are the foundry; your Python `recover(oracle)` reads `oracle.netlist()`, calls `oracle.query(x)` within the budget and returns `{"key": [bits]}`. You win when the key unlocks the secret circuit on all 32 inputs.

- **Six XOR key gates, 32 queries:** the distinguishing-input loop always finishes — success 1.
- **A 4-bit SARLock block, 8 queries:** the loop alone needs 15 and reaches 9/16; reading the netlist reaches 1.

Download `logic-lock-python-kit.zip` from the panel for `oracle.py`, `run_game.py`, the starter, worked solutions, shared fixtures and native tests. The contract and derivations are in [docs/attack-challenge.md](docs/attack-challenge.md). Build decisions, including where this lab departs from its brief, are in [docs/decisions.md](docs/decisions.md); the outside review of 2027-01-01 and what changed are in [docs/review-2027-01-01.md](docs/review-2027-01-01.md).

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
