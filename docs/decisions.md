# Decisions made while building this lab (2027-01-01)

Recorded here instead of stopping to ask, as the build instructions require.

## Accent: #fa38fa, not the brief's #f4f425

The brief assigned `#f4f425` and asked for a check against the live catalog and
neighbouring cards. In CIELAB it is ΔE 13.2 from `#f5ea47` (a lab built the same
day) and ΔE 17.6 from crypto-lab-consensus-arena's `#caf425`: two lemon yellows
side by side on the catalog. A search over 360 hues at three saturations and
three lightnesses, against all 238 accents in `corpus/labs.jsonl` plus the 15
labs built on 2026-12-31/2027-01-01, put `#fa38fa` furthest from every one of
them (nearest: crypto-lab-isogeny-atlas `#c65cff`, ΔE 23.4). Contrast:
6.32:1 on the page, 6.20:1 on the top bar; ink `#2b0030` on it 6.12:1; the text
variant `#fca3fc` 10.62:1. The unused light audit palette uses `#b51fb5`
(3.39:1 on the bar, white on it 5.49:1) and text `#8c128c`.

## The brief named the wrong paper as SARLock's source

Brief said: “SARLock (EP2016-0590)” and asked to transcribe the SARLock
construction from EP2016-0590. That is wrong: EP2016-0590 is Xie and
Srivastava, “Mitigating SAT Attack on Logic Locking”, CHES 2016 — the Anti-SAT
paper (its §4.1 builds g(X ⊕ Kl1) ∧ ḡ(X ⊕ Kl2)). The SARLock paper itself
(Yasin et al., HOST 2016) is not in the owner's library and was not read, so it
is not cited. SARLock's construction is taken from the description in
EP2017-0348 (Yasin, Mazumdar, Sinanoglu and Rajendran, removal attacks, §2.5
and §5.1): the original circuit intact, a comparator (I == K) and a mask that
suppresses the flip for the correct key ks. Because the cited source is the
Anti-SAT paper, exhibit 05 builds BOTH: SARLock (2ⁿ − 1 DIPs) and Anti-SAT
with g = AND (2ⁿ DIPs, Theorem 1's bound attained). The brief's unbuilt
Countermeasure seam therefore names CAS-Lock instead of Anti-SAT.

Acceptance check D: the brief's expectation 2⁴ − 1 = 15 for a 4-bit SARLock key
is confirmed from the construction (derivation in
src/attack/countermeasure.test.ts) and by the run.

## The negative-claim fixture uses two XNORs, not two XORs

Brief said: two XOR key gates in series on one wire give a recovered key that
differs bitwise from the inserted one. With two XORs the inserted key is 00, and
this lab's deterministic solver (decisions in a fixed order, false first)
returns 00 — equal. Keys 00 and 11 are equivalent for any two gates in series,
so the fixture uses two XNOR key gates on N16: inserted 11, recovered 00,
functionally correct on 32 of 32 inputs.

## c17 has no unobservable wire

Brief edge case: “key gate on an output already unobservable: attack ends with
no DIP at iteration 1.” Every wire of c17 reaches an output (a unit test puts
one key gate on each of the 11 nets and finds a DIP at iteration 1 every time),
so no placement on the page can reach this case. It is a named unit test on an
absorption circuit, y = a ∧ (a ∨ (b ⊕ K0)), where the attack ends with no DIP,
no query, and both keys correct.

## A combinational cycle cannot come from a placement

A key gate spliced into an existing wire cannot close a loop or leave a net
unread. The lab still validates every locked netlist and refuses cycles,
dangling nets, double drivers and undriven fan-ins with the reason (unit-tested
on hand-made netlists). On the page, the reachable placement refusals are: a
net that does not exist, a branch that does not exist, a key input, a
malformed entry, and more than eight key gates.

## Stem and branch

`N11` locks the stem (every reader, including an output pin); `N11>N19` locks
the one branch into N19. Branch key gates sit next to their reader and stem key
gates next to the driver; both are resolved against the original netlist.

## No worker

The brief's architecture asks for long runs in a cancellable worker. The
longest run on the page (Anti-SAT with n = 5: 32 DIPs, plus the XOR comparison
and the n = 2…5 sweep) completed in well under a second in Node on this
machine; all runs in the exploratory script together took 0.5 s. The attack
runs on the page's thread with an iteration budget (and a time budget in the
API); a run that reaches either is reported as “not finished within the
budget”, never as a result.

## The Challenge uses secret random circuits, not c17

An attacker who knows the original function does not need the chip, so a
Challenge on c17 itself would be a puzzle about a known answer. Each game draws
a circuit with c17's wiring and random gate functions and inversions. The key
gates are all XORs and the designer toggles the reader's inversion by the key
bit, so the netlist is identical for (inversion f, key k) and (f ⊕ 1, k ⊕ 1):
tested in TypeScript and in Python.

## Gate types give the key away in exhibits 02–04

There the locked netlist shows XOR for a 0 and XNOR for a 1, as FACT 2 of the
brief defines. The page says so, and says the SAT attack never reads gate
types. The Challenge hides them.

## The paper text as extracted

The Drive text of Subramanyan et al. renders Algorithm 1's miter as “(Y1 =
Y2)”: the ≠ sign was lost in extraction. Line 3 and the theorem's proof sketch
make clear it is Y1 ≠ Y2, as implemented.
