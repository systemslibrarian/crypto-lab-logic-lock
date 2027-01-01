# Claims and their evidence — Logic Lock

Every claim the page makes, how it is produced, the test that pins it, the source, and how far it can be read.

| Claim | Execution mode | Evidence (test name) | Source | Interpretation limit |
|---|---|---|---|---|
| c17's truth table is the brief's 64-character string, SHA-256 d3346ea8…923d3b5c | computed | unit `c17 truth table matches the brief KAT…`; claims `c17 and its key gates…` | ISCAS-85 c17; brief acceptance check A | — |
| An XOR key gate passes at 0, an XNOR at 1; every placement of 1–8 key gates with the inserted key computes c17; a wrong key's rows match an independent model | computed | unit `XOR key gate passes at 0, XNOR at 1…` (434 placements); claims `c17 and its key gates…` | Roy, Koushanfar and Markov 2008, §4 | Gate types show the key in exhibits 02–04; the page says so |
| Stem and branch placement mean what the page says; bad placements are refused with the reason | computed | unit `stem and branch…`, `fail-closed: placements…`, `fail-closed: netlist validation…` | Brief FACT 5 | A cycle cannot arise from splicing; validation is tested on hand-made netlists |
| The Tseitin clauses of each gate have exactly its truth table; the CDCL solver agrees with brute force | computed | unit `each gate encoding has exactly the gate truth table`, `CDCL agrees with brute force on 400 random 3-CNFs…` | — | A small solver; no claim about speed |
| The SAT attack (Algorithm 1) ends with a functionally correct key on twelve curated placements of six key gates, with at most 32 DIPs | computed | unit `SAT attack on twelve curated placements…` (judged by an independent model) | Subramanyan, Ray and Malik 2015, §II-C | c17 only |
| Every DIP distinguishes its two keys on the circuit; the chip answers as c17; the keys left equal an independent enumeration | computed | unit `every DIP distinguishes…`, `the key-space counts…`; claims `the SAT attack: every DIP re-derived…` | Subramanyan et al. 2015 | Enumeration only up to 8 key bits |
| Fail-closed: no key gates, an unobservable key gate, a tampered oracle (UNSAT), a budget, a lying solver | computed | unit `fail-closed: zero key gates…`, `…a key gate nothing can observe…`, `…a tampered oracle…`, `…a budget too small…`, `…a solver whose input does not distinguish…`; claims `fail-closed: a tampered chip…` | Brief edge cases | The unobservable case is not reachable on c17 (docs/decisions.md) |
| Invariant 1: the attack gets the locked netlist and an oracle that offers `query` alone | computed | unit `invariant 1…` | Brief invariant 1 | — |
| SARLock needs 2ⁿ − 1 DIPs and Anti-SAT 2ⁿ, for n = 2…5; each wrong key corrupts 2^(5−n) of 32 rows | computed | unit `SARLock DIP count is 2^n − 1…`, `Anti-SAT…`, `output corruption…`; claims `point functions…` | Yasin et al. (TETC) §2.5, §5.1; Xie and Srivastava 2016, §4.1–4.2 | Blocks without the papers' obfuscation |
| The skew attack picks the block's output gate with ADS = 1 − 2 · 0.5ⁿ, and stripping it gives c17 on 32 of 32 rows | computed | unit `SPS removal…`; claims `removal…` | Yasin et al., §2.6, §3.3, eq. 10 | Exact skews by enumeration; plain blocks only |
| Challenge: the worked program wins 1 and 1; the control 1 and 9/16; the kit rebuilds the page's netlists from the same bytes and replays six games | computed | unit `the worked program wins exactly as predicted…`, `the control…9 of 16`, fixtures; Python `test_shared_browser_python_fixtures`, `test_worked_program_wins_exactly_as_predicted`, `test_control_wins_sarlock_exactly_when_ks_is_at_most_8`; claims `the worked Python program wins exactly as predicted…` | Subramanyan et al. 2015; Yasin et al. | c17-sized secret circuits, at most 64 keys |
| The Challenge netlist hides every key bit | computed | unit `the netlist hides the key…`; Python `test_the_netlist_hides_each_key_bit` | — | Against reading the netlist; not against the chip |
| Removal attacks and the “End of Logic Locking?” critique | text only | exhibit 06 | Yasin et al.; Engels, Hoffmann and Paar 2019 | Summaries of what the papers say |
| Negative claim | computed | claims `the negative claim: two cancelling XNOR key gates pass every check, and the recovered key is not the inserted one` | Subramanyan et al. 2015 (the theorem after Algorithm 1) | See below |

## Negative claim

> The recovered key unlocks this chip's function. It is not necessarily the key the designer inserted — functional equivalence is all the oracle can certify.

Fixture: exhibit 04, “Load two key gates that cancel”. Two XNOR key gates in series on N16, inserted key 11. Each DIP distinguishes its keys on the circuit ✓, the recovered key reproduces every chip answer ✓, no DIP is left ✓, the netlist matches c17 on 32 of 32 inputs ✓ — **FUNCTIONALLY CORRECT — AND NOT THE INSERTED KEY**: the solver returns 00. The claims suite parses the published netlist with its own parser and shows that no input tells 00 and 11 apart.

## Mutations

`scripts/mutate.mjs`: 19 of 19 killed (`mutations/observed.json`), among them the brief's six (miter on one output, the chip's answer constraining K1 only, XNOR as XOR, a NAND clause missing, “recovered” as bitwise equality, the DIP used unchecked) and both §4.1d bites. `mutations/check-student-challenge.mjs`: 11 of 11 killed (`docs/evidence/student-challenge-mutations.json`).
