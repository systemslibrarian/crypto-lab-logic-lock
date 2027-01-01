# Challenge: play the foundry

The Challenge tab and the Python kit run the same game. You are the foundry.
You hold the locked netlist of a secret circuit and one activated chip, and you
may ask the chip a limited number of questions. Return a key that unlocks it.

## Game contract

- **One game.** The page draws 16 random bytes with one
  `crypto.getRandomValues` call, the kit with one `secrets.token_bytes` call.
  Bytes 0–5 pick each gate's function (AND, OR, NAND, NOR, XOR, XNOR, by the
  byte mod 6); bytes 6–7 are the twelve gate-input inversion marks; bytes 8–13
  drive a Fisher–Yates shuffle that picks six of the twelve gate-input wires;
  byte 14 holds the six XOR-lock key bits and byte 15 the SARLock key.
- **The secret circuit.** c17's wiring — five inputs x0…x4, six two-input
  gates n0…n5, outputs n4 and n5 — with the gate functions and inversions
  drawn as above. Its function is unknown to you.
- **Exercises.** `xor-lock`: six XOR key gates on the chosen wires, 32
  queries. The designer hides each key bit by toggling the inversion mark of the
  wire's reader, so every key gate is an XOR and the marks are uniformly random
  whatever the key. `sarlock`: no XOR key gates; a 4-bit SARLock block (a
  comparator on x0…x3 and a mask with the correct key hard-wired, as Yasin et
  al. describe it) flips output n4. 8 queries.
- **The view.** `oracle.netlist()` returns `{"inputs", "keys", "outputs",
  "gates", "budget"}`; each gate is `{"out", "type", "in"}` and a fan-in
  written `"!n"` reads net `n` inverted. It may be called any number of times.
  `oracle.query(x)` takes an integer 0…31 whose bit i is input x_i and returns
  the chip's outputs `[y0, y1]`; each call counts against the budget.
- **Answer.** `{"key": [bits]}`, one 0 or 1 per key input, k0 first. You win
  when the locked netlist with that key computes the secret circuit on all 32
  inputs — any such key, not only the inserted one.
- **Fail-closed.** A bad input, a query over budget, arguments to `netlist`,
  a malformed answer, an exception or a time-out (4 seconds per game) stops
  the batch, and the batch gives no success rate.

The kit builds the same netlist from the same bytes with its own code.
`python/fixtures/cases.json` pins six games the page played — bytes, netlist,
inserted key, and every query, answer and key of both programs — and the kit's
tests rebuild and replay them.

## Predictions derived before implementation

- `xor-lock`: the distinguishing-input loop (query an input on which two keys
  still consistent with every answer disagree; keep the keys that match) never
  asks the same input twice, so it ends within 32 queries with only keys that
  behave alike left — each of them unlocks the chip (Subramanyan, Ray and
  Malik, Algorithm 1 and its theorem). Success 1.
- `sarlock`: a wrong key K corrupts only inputs whose x0…x3 spell K, so each
  query can rule out at most one wrong key, and 15 must go: the loop cannot
  finish in 8. But the netlist alone separates the keys: a wrong key's truth
  table differs from the correct key's on 2 rows and from any other wrong
  key's on 4. The remaining key nearest all the others is the correct one.
  Success 1.
- **Worked program** (the loop, then the nearest remaining key when keys of
  different behaviour remain) reaches 1 and 1. **Control** (the loop, then the
  lowest-numbered remaining key, key index i having k_j = bit j of i) reaches 1
  on `xor-lock` and 9/16 on `sarlock`: its queries are the inputs 0, 1, 2, …
  skipping the correct key's pattern, so after 8 of them the lowest key left is
  the correct one exactly when that key's index is 8 or less.

The unit suite plays both programs through the page's game, and checks 9/16 by
running the control against all sixteen SARLock keys; the Python suite does the
same through its own builder and the separate-process runner.

## Negative controls and interpretation

- A broken rule ends the run and is never counted as a loss.
- A win with a key that differs from the inserted one is a real win: it is
  the lab's negative claim (exhibit 04). The chip's answers certify function,
  not bits.
- A win on `sarlock` with fewer queries than the loop needs is a structural
  attack: it reads the netlist, not the chip, as the removal attack in exhibit
  05 does. It says nothing about SARLock on a netlist whose block is hidden.
- These results concern c17-sized circuits with at most 64 keys.

## Further reading

- **Logic locking, first.** Roy, Koushanfar and Markov, “EPIC: Ending Piracy of Integrated Circuits,” DATE 2008. [doi:10.1109/DATE.2008.4484823](https://doi.org/10.1109/DATE.2008.4484823)
- **Anti-SAT.** Xie and Srivastava, “Mitigating SAT Attack on Logic Locking,” CHES 2016. [doi:10.1007/978-3-662-53140-2_7](https://doi.org/10.1007/978-3-662-53140-2_7)
- **SARLock, and removing the blocks.** Yasin, Mazumdar, Sinanoglu and Rajendran, “Removal Attacks on Logic Locking and Camouflaging Techniques,” IEEE TETC. [doi:10.1109/TETC.2017.2740364](https://doi.org/10.1109/TETC.2017.2740364)
- **The attacker model.** Engels, Hoffmann and Paar, “The End of Logic Locking? A Critical View on the Security of Logic Locking,” IACR ePrint 2019/796 (no DOI). [https://eprint.iacr.org/2019/796](https://eprint.iacr.org/2019/796)
- **The SAT attack.** Subramanyan, Ray and Malik, “Evaluating the Security of Logic Encryption Algorithms,” IEEE HOST 2015. [doi:10.1109/HST.2015.7140252](https://doi.org/10.1109/HST.2015.7140252)
