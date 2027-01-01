# Build brief — crypto-lab-logic-lock

Written 23 November 2026; revised the same day after an external review (corrections are built into the text). Paste this whole file to the coding agent, or save it as `brief.md` in the new
repo. It is self-contained apart from `_MASTER-TEMPLATE.md`, which must be in the repo root (or
readable at `audits/_MASTER-TEMPLATE.md` in the crypto-lab catalog repo).

> **STATUS: READY — build after the PRE-FLIGHT checks and the items marked "confirm".**

**Where this lab came from.** The owner's Master Catalog (Google Sheet "00 - Master Catalog - All
Crypto Papers") was matched against all 264 Crypto Lab labs on 23 November 2026. 85 papers in the
owner's library matched no existing lab well and were grouped automatically under
"Proposed: Logic Lock" (see the catalog's **Proposed New Labs** tab and the packet file
"CL packets - Proposed new labs"). That grouping is loose. Build from the canonical sources below,
not from the whole group.

**Using the owner's papers.** The sources below are in the Master Catalog with Paper IDs, DOIs and
Google Drive links; your session has Drive access — read them there to fill gaps and to confirm
every fact this brief tells you to confirm. Some copies are paywalled or institution-licensed:
use what you learn from them, cite them by title and DOI, quote at most a sentence where exact
wording matters, and never copy text, figures, tables or the PDFs themselves into the repo or the
README. Figures and tables from the papers may be recreated from the underlying concepts and the
lab's own computed data, in the lab's own design. Do not trace or replicate a paper's figure
layout, labels, or styling. Sources marked "not in the library" must be obtained from the
publisher; if you cannot reach one, say so in your report and do not reconstruct its content from
memory.

---

## KICKOFF (read this first)

Build a new Crypto Lab browser demo (Vite + TypeScript, static site, no backend) in the
repository **`crypto-lab-logic-lock`**.

Read `_MASTER-TEMPLATE.md` in full and treat it as the BINDING spec for build, teaching, look,
accessibility, README and deploy. If `audits/kickoff.md` has been given to you, it governs how you
work inside this repo. This brief supplies only the demo-specific facts and the acceptance checks.
Where the template and this brief disagree on build/teach/look/a11y, the template wins. Where this
brief states cryptographic facts, check them against the cited primary source and by computation;
if you find one wrong, do not silently deviate: write "Brief said X; that is wrong because Y
(source or computation)" in your report and build the correct thing.

Build to every standard in the template, in its order: §1 Build, §3 Look, §2 Teach,
§4 Accessibility (including §4.1a setup rules, §4.1b claims suite, §4.1c mutation discipline run
from a script, §4.1d negative claim, §4.1e zero-test guard), §5 README, §6 Deploy with §6.1 and §6.2.

Hard rules (from the template; repeated because they are the ones that get broken): real
computation only, never a canned or simulated verdict; honest scoping in the page and the README;
do NOT weaken a gate to get a green run; if something cannot pass honestly, leave it failing and
say so. Do not touch the shared catalog files. Copy the top bar from an existing lab. Copy the
accessibility gate and `claims.spec.ts` shape from `crypto-lab-schnorr-forge` and rewrite every
lab-specific passage. Tests are written from the expected outcomes in this brief and the cited
sources, never from your own implementation's output; a mutation must break the mechanism behind a
verdict, not the flag that displays it.

When done, report: one-line summary with the test count; the mutation ledger (each mutation,
killed or not); every "confirm" item below with what the source actually says; confirmation that
grouping / auto-merge / PR gate / workflow_dispatch are all present; and the card metadata listed
at the end of this brief.

---

## BATCH-WIDE REQUIREMENTS (apply to every lab in this batch)

1. **Claim-to-evidence table** in the README and in a `claims.md`: claim | execution mode (computed / simulated model / text only) | evidence (test name) | source (section/page) | interpretation limit.
2. **Split the tests:** deterministic correctness; source KATs; property tests; statistical demonstrations. Only the first three gate CI. Statistical results are displayed with N and a 95% confidence interval and never used as flaky pass/fail cut-offs.
3. **Randomness:** the UI uses `crypto.getRandomValues`; tests inject a deterministic seeded RNG through an interface. Test seeding must never leak into the shipped default (a test asserts the default RNG is the cryptographic one).
4. **Exact encodings:** state the byte encoding of every hash/HMAC input, transcript, group element, integer and domain-separation label, in the code comments and the README.
5. **Independent oracle:** every "brief author's computation" is reproduced by a concrete independent route — a published vector, a second algorithm, an algebraic invariant, or a separately written reference in the test — and is never the only oracle.
6. **Boundaries:** subgroup/on-curve checks, canonical encodings, strict parsing and domain-separated transcript hashes wherever group elements, signatures or ciphertexts cross a module boundary.
7. **Threat-model line on every attack exhibit:** attacker inputs, oracle access, trusted components, success event, and what the exhibit does not establish.
8. **Units:** report trials, queries, samples and operations as separate, named quantities.
9. **No stochastic ordering assertions** ("A must be lower than B") unless a theorem guarantees them; use fixed fixtures or estimates with uncertainty.
10. **Wording:** never "secure" from a browser trial. Use "passed this check", "observed in this experiment", or "no distinguisher found within this budget". A timeout is "not completed within the budget".
11. **Figures:** may be recreated from the papers' concepts and the lab's own computed data, in the lab's own design; never trace a paper's layout, labels or styling.

---

## NEW DEMO BRIEF

- Repo name:         crypto-lab-logic-lock
- Short name (H1):   Logic Lock
- Subtitle:          XOR/XNOR key gates · SAT attack · distinguishing inputs
- One-liner:         Browser-based logic locking — the ISCAS-85 c17 circuit locked with XOR/XNOR key gates side by side with the oracle-guided SAT attack, with distinguishing input patterns found live, the key space pruned each iteration, and a correct key recovered from a working chip
- Concept to teach:  Logic locking hides a circuit's function behind a key so an untrusted foundry cannot use it. If the attacker owns one activated chip to query, a SAT solver can pick inputs that split the remaining keys and recover a functionally correct key in a handful of queries.
- Primitives/spec:   P. Subramanyan, S. Ray, S. Malik, "Evaluating the security of logic encryption algorithms", IEEE HOST 2015 (the SAT attack; in the intake folder — Algorithm 1 is the DIP loop). Countermeasure papers in the library: SARLock (EP2016-0590), Anti-SAT (EP2017-0761), removal attacks (EP2017-0348), Double DIP (EP2017-0290). The ISCAS-85 c17 benchmark netlist.
- Accent (--accent): #f4f425   (assigned centrally for this batch of 25 to differ from every accent recorded in the crypto-lab corpus on 23 November 2026; confirm against the live catalog and neighbouring cards)
- Favicon emoji:     🔐
- In scope:          see SCOPE below
- Non-goals:         see SCOPE below

GitHub "About" line: use the one-liner above.

---

## PRE-FLIGHT (verify, do not assume)

1. Confirm the repository name is free under `systemslibrarian` and no catalog card is titled
   "Logic Lock".
2. In the catalog repo, search `CATALOG.md`, `corpus/labs.jsonl` and the lab READMEs for
   `logic locking`, `logic encryption`, `SAT attack`, `distinguishing input`, `key gate`, `c17`. If an existing lab already teaches this lab's core
   mechanism, STOP and report which lab and which panel — do not build a duplicate.
3. Labs the brief author expects to be neighbours (link the ones that exist under Related Demos,
   and do not re-teach what they already teach):
   - SAT Break (`crypto-lab-sat-break`)
   - Glass Box (`crypto-lab-glass-box`)
   - Model Breach (`crypto-lab-model-breach`)
4. Playwright port: ask the catalog tool (`node tools/port-sync.js` in the catalog repo). If you
   cannot reach the catalog repo, stop and ask the owner for a port. Never 4173.

---

## SOURCES AND WHAT EACH IS FOR

In the owner's Master Catalog (rows marked "intake (new)" were supplied on 23 November 2026 and sit in the Drive folder "04 - Upload New Papers Here" until catalogued):

| Paper ID | Title | Year | Venue | DOI | Copy |
|---|---|---|---|---|---|
| EP2016-0590 | Mitigating SAT Attack on Logic Locking | 2016 | Cryptographic Hardware and Embedded Systems – CHES 2016 | 10.1007/978-3-662-53140-2_7 | [Drive](https://drive.google.com/file/d/1a5hZGvUI2DBeuRPkKIgt82FZmySIB3gj/view?usp=drivesdk) |
| EP2017-0761 | Anti-SAT: Mitigating SAT Attack on Logic Locking | 2017 | IEEE Transactions on Computer-Aided Design of Integrated Circuits and Systems | 10.1109/tcad.2018.2801220 | [Drive](https://drive.google.com/file/d/1YchTRQAD4DYA1BPYpAR2MULfWznm734r/view?usp=drivesdk) |
| EP2017-0348 | Removal Attacks on Logic Locking and Camouflaging Techniques | 2017 | IEEE Transactions on Emerging Topics in Computing | 10.1109/tetc.2017.2740364 | [Drive](https://drive.google.com/file/d/1YPcAma0nQNHohPXOYGsUi5pGbrNtDdUM/view?usp=drivesdk) |
| EP2017-0290 | Double DIP: Re-Evaluating Security of Logic Encryption Algorithms | 2017 | — | — | [Drive](https://drive.google.com/file/d/1t_3ssxgtfz5SXQNLZT44DNj4CZtgAF4f/view?usp=drivesdk) |
| EP2019-0796 | The End of Logic Locking? A Critical View on the Security of Logic Locking | 2019 | — | — | [Drive](https://drive.google.com/file/d/1jeVm5jQYACW-AfmtGL5K6sFFOI6G-q4h/view?usp=drivesdk) |
| intake (new) | Evaluating the Security of Logic Encryption Algorithms (Subramanyan, Ray, Malik) | 2015 | IEEE HOST 2015 | 10.1109/HST.2015.7140252 | [Drive](https://drive.google.com/file/d/12DdaNs6uVaCsAvhEjEKQZcb13NKD37SL/view?usp=drivesdk) |
| intake (new) | EPIC: Ending Piracy of Integrated Circuits (Roy, Koushanfar, Markov) | 2008 | DATE 2008 | 10.1109/DATE.2008.4484823 | [Drive](https://drive.google.com/file/d/1OzoXWyE8NlvFHn3XQFCvGLG09OXsoW-U/view?usp=drivesdk) |

Not in the library (obtain from the publisher; cite by title, authors, venue, year):
- none named

---

## FACTS (write tests from these, not from your code)

1. **c17** (ISCAS-85): inputs N1, N2, N3, N6, N7; outputs N22, N23; gates N10 = NAND(N1,N3), N11 = NAND(N3,N6), N16 = NAND(N2,N11), N19 = NAND(N11,N7), N22 = NAND(N10,N16), N23 = NAND(N16,N19).
2. **Locking.** Insert key gates on chosen wires: an XOR key gate passes the wire unchanged when its key bit is 0; an XNOR gate when its key bit is 1. The locked netlist with the correct key equals the original function.
3. **SAT attack** (Subramanyan et al.): build a miter of two copies of the locked circuit with keys K1, K2 and shared input X; ask the solver for X with differing outputs (a distinguishing input pattern, DIP); query the activated chip (oracle) for the true output on that X; add constraints that both K1 and K2 must reproduce it; repeat until no DIP exists; any key satisfying all constraints is functionally correct. Verify each step against the paper's algorithm listing.
4. **What the attack returns.** A key that is functionally equivalent to the correct one on all inputs — not necessarily the inserted bit string.
5. **Placement legality.** A key gate is inserted on a wire (net) between its driver and all of its fanout, or on one named fanout branch; the brief requires the lab to state which and to reject any placement that creates a combinational cycle or leaves a dangling net.
6. **Countermeasures** (SARLock, Anti-SAT) force exponentially many DIPs at the cost of low output corruption; removal attacks then strip the point-function block. One panel, sourced to the library papers.

---

## SCOPE

In scope, as exhibits in this order:

1. **What locking is.** Plain-language intro: the design house, the foundry, the activated chip.
2. **c17 and its key gates.** The netlist drawn as gates; the learner picks wires to lock (up to 8 key gates) and sees the truth table with a wrong key differ from the original.
3. **The SAT attack, one iteration at a time.** The miter, the DIP the solver returns, the oracle answer, the keys ruled out (counted by enumeration for small key sizes).
4. **Recovered key.** Functional equivalence checked over all 32 inputs; note that the recovered key may differ bitwise from the inserted key yet be functionally correct.
5. **SARLock-style point function.** Add the countermeasure; watch DIP count grow; show its low output corruption.
6. **Honest limits.** One text panel: removal attacks; what the 2019 "End of logic locking?" paper (EP2019-0796) argues — read it first and summarise only what it says.

Non-goals (say so on the page and in the README): real netlists beyond toy size; camouflaging; sequential (scan-chain) locking; any statement about a commercial EDA tool.

---

## SECURITY / CORRECTNESS INVARIANTS

1. The attacker sees the locked netlist and an oracle query function only; the correct key lives in the oracle module (tested).
2. "Key recovered" requires functional equivalence on all 2^5 inputs, never bitwise key equality alone, and the page reports both.
3. The SAT solver is a real CDCL/DPLL implementation over the CNF (Tseitin) encoding; if a library is used (e.g. a WASM MiniSat), name and justify it per §0; the DIP must be re-checked by direct circuit evaluation before use.
4. Iteration count and queries are counted by the code that runs them.

If an invariant conflicts with a feature, the invariant wins.

---

## ARCHITECTURE

`circuit/netlist.ts` (gates, evaluation), `circuit/lock.ts`, `sat/cnf.ts` (Tseitin), `sat/solver.ts`, `attack/satattack.ts`, `attack/sarlock.ts`, `src/ui/`. Pure modules with no DOM under `src/`, UI under `src/ui/`, long runs in a cancellable
worker with a time budget ("not finished within the budget" is never reported as a result).

---

## UI AND VISUAL SEMANTICS

Follow §3. Gate diagram with locked wires marked by text label and shape, not colour alone; DIP and oracle answer side by side; a key-space table (keys still consistent) for key sizes ≤ 8. State is never carried by colour alone (icon + text + colour); layout stacks
below 640px; plain-language "what is this / why it matters" intro before any number or hex.

---

## EDGE CASES (each fails closed and teaches via its message)

- Zero key gates: the page says there is nothing to attack.
- Key gate on an output already unobservable: attack ends with no DIP at iteration 1; page explains why every key is functionally correct.
- Oracle returns inconsistent answers (a tampered oracle control, clearly labelled): solver reports UNSAT and the page says the oracle is not a fixed function.
- Key size above the in-browser budget: "not finished within the budget".
- Placement that would create a combinational cycle or an ambiguous fanout: refused with the reason.

---

## EXTENSION SEAMS (shape now, do not build)

`Oracle` interface (a scan-chain oracle later); `Countermeasure` interface (Anti-SAT, CAS-Lock); mark with `// [extension] point`. Mark each with `// [extension] point` and name it on the page as "not built here".

---

## ACCEPTANCE CHECKS — expected outcomes, derived independently of any implementation

Values marked "brief author's computation" were computed in Python from the definitions stated
here; reproduce them with your own code. Any value labelled "confirm" must be checked against the
named source before it becomes a test.

**A. c17 truth table.** Inputs ordered N1 N2 N3 N6 N7 (N1 most significant), outputs N22 N23, rows 0…31 concatenated as a 64-character 0/1 string:
`0001000100010000111111111111000000010001101110101111111111111010`
(SHA-256 of that ASCII string = `d3346ea82ad81111239f6c090ebe06e8687c1d61a6fadb909034a390923d3b5c`; brief author's computation from the netlist in FACTS 1).
**B. Locking identity.** For every placement of 1–8 key gates and the correct key, the locked truth table equals check A; for every wrong key, the page's "differs" count equals the test's own count.
**C. SAT attack outcome.** On a curated set of at least 10 structurally distinct placements of 6 key gates (listed in the test with the wires used; include cancelling gates, gates on reconvergent fanout, and gates feeding both outputs), plus optional seeded fuzzing, the attack terminates and the returned key is functionally equivalent on all 32 inputs (asserted by the test's own evaluator, not the lab's). DIP count ≤ 32.
**D. SARLock growth.** Transcribe the SARLock construction from EP2016-0590 (comparator, mask, flip signal, key/output convention) with section references, then derive the expected DIP count for a 4-bit key from that construction and pin it. The brief author's expectation is 2^4 − 1 = 15, but do not assert it until the construction is pinned.
**E. Mutations:** (1) miter compares one output only; (2) oracle constraint added for K1 only; (3) XNOR gate implemented as XOR; (4) Tseitin clause for NAND missing one clause; (5) "recovered" set on bitwise key equality; (6) DIP used without re-evaluating it on the circuit.
**F. Fail-closed named tests:** every EDGE CASE; invariants 1–3.

---

## NEGATIVE CLAIM (§4.1d)

Claim, scoped to the construction on the page: **"The recovered key unlocks this chip's function. It is not necessarily the key the designer inserted — functional equivalence is all the oracle can certify."**

Evidence fixture: Exhibit 4 on a placement where two key gates cancel (e.g. two XORs in series on one wire): equivalence check green on all 32 inputs, recovered key ≠ inserted key bitwise, verdict `FUNCTIONALLY CORRECT — AND NOT THE INSERTED KEY`.

The three §4.1d assertions go in `e2e/claims.spec.ts`. Bite tests: delete the negative-claim text
and assertion 3 must fail; break a check inside the fixture and assertion 2 must fail.

---

## README NOTES

Follow §5. "What It Is" names the exact primitives, the security model, what is real vs modelled,
and "not production software — a teaching demo". "When to Use It" includes at least one "do NOT".
"What Can Go Wrong" is the concept line. "Real-World Usage": only what a cited primary source
states, with dates. "Build & Verify": test count, the KATs above, the mutation ledger summary, and
the a11y gate. Credit papers by title, authors and DOI, linking publisher pages, never PDF copies.
State that c17 is a toy and that the attack's cost on real designs is a research question; cite the papers by title.

---

## CARD METADATA TO REPORT BACK (for the catalog session; do not edit the catalog yourself)

Title: Logic Lock. Subtitle as above. Suggested category: ATTACKS. Suggested level:
advanced. Chips: only what the source actually implements. Accent #f4f425. After the
lab is live, the catalog session should rerun the Master Catalog lab match so the "Proposed:
Logic Lock" papers move to this lab.

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
