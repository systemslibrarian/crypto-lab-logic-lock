# Logic Lock — Python kit

Play the foundry: recover a working key for a locked chip from its netlist and
a limited number of queries to one activated chip, in plain Python.

```bash
python run_game.py starters/foundry.py --exercise xor-lock
python run_game.py solutions/worked.py --exercise sarlock --trials 64
python -m unittest discover -s tests -v
```

Your program defines `def recover(oracle) -> dict:`. `oracle.netlist()`
returns the locked netlist — `{"inputs", "keys", "outputs", "gates",
"budget"}`, each gate `{"out", "type", "in"}`, a fan-in `"!n"` meaning net `n`
inverted — as often as you like. `oracle.query(x)`, with x an integer 0…31
whose bit i is input x_i, returns the chip's outputs `[y0, y1]` and counts
against the budget. Return `{"key": [bits]}`, k0 first. You win when the key
makes the netlist compute the secret circuit on all 32 inputs.

As on the page, your program runs in a separate Python process. It receives an
oracle with the methods `netlist` and `query` and nothing else. A query over
budget, a bad input, a malformed answer, an exception or more than 4 seconds
ends the whole run.

## Exercises

- `xor-lock`: six XOR key gates whose bits the netlist hides; 32 queries.
- `sarlock`: a 4-bit SARLock block on the first output; 8 queries.

Each game draws a secret circuit with c17's wiring and random gate functions
and inversions, so its function is unknown to you.

## Files

- `labkit/game.py` — the game, built from 16 random bytes exactly as the page
  builds it, with the kit's own code and its own netlist evaluator.
- `fixtures/cases.json` — six games the page played: bytes, netlist, inserted
  key, and every query, answer and key of the worked program and the control.
  The tests rebuild each netlist from its bytes and replay the answers.
- `starters/foundry.py` — one query, then the all-zero key.
- `solutions/worked.py` — the distinguishing-input loop, then the remaining
  key nearest all the others: success 1 and 1.
- `solutions/control.py` — the loop alone, then the lowest-numbered key left:
  success 1 and 9/16.
