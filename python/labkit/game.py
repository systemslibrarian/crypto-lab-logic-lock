"""Native mirror of the Logic Lock Challenge: play the foundry, unlock the chip.

For this classroom game only. Each game builds, from 16 random bytes, the same
secret circuit and locked netlist the page builds (src/challenge/unlock-game.ts),
byte for byte, with its own code: c17's wiring with random gate functions and
random input inversions, then six XOR key gates (xor-lock) or a 4-bit SARLock
block (sarlock). python/fixtures/cases.json pins the netlists the page built and
replays its games through the programs here.

Encodings: an input x is an integer 0..31 whose bit i is input x_i; a key is a
list of bits, k0 first; query returns [y0, y1]; a fan-in "!n" is net n inverted.
"""

import secrets

GAME_BYTES = 16
INPUTS = 5
TYPES = ("AND", "OR", "NAND", "NOR", "XOR", "XNOR")
WIRING = (("x0", "x2"), ("x2", "x3"), ("x1", "n1"), ("n1", "x4"), ("n0", "n2"), ("n2", "n3"))

EXERCISES = {
    "xor-lock": {"keyGates": 6, "sarlock": 0, "budget": 32},
    "sarlock": {"keyGates": 0, "sarlock": 4, "budget": 8},
}

# The same refusal texts as the page.
QUERY_MESSAGE = "query takes one integer x from 0 to 31: bit i of x is input x_i."
NETLIST_MESSAGE = "netlist takes no arguments."
CLOSED_MESSAGE = "This game is already closed."


def budget_message(n):
    return f"The query budget is {n}; this game allows no more queries."


def return_message(n):
    return f'Return {{"key": [...]}}: a list of {n} bits, each 0 or 1.'


class GameError(Exception):
    """A fail-closed game contract violation."""


FN = {
    "AND": lambda a: int(all(a)),
    "OR": lambda a: int(any(a)),
    "NAND": lambda a: int(not all(a)),
    "NOR": lambda a: int(not any(a)),
    "XOR": lambda a: sum(a) % 2,
    "XNOR": lambda a: 1 - sum(a) % 2,
}


def evaluate(net, x, key):
    """Outputs of a netlist dict for input x and a key."""
    v = {name: (x >> i) & 1 for i, name in enumerate(net["inputs"])}
    v.update(zip(net["keys"], key))
    for g in net["gates"]:
        v[g["out"]] = FN[g["type"]]([1 - v[f[1:]] if f.startswith("!") else v[f] for f in g["in"]])
    return [v[o] for o in net["outputs"]]


def secret_of(exercise, data):
    """(original, locked, key) for one game, from its 16 bytes."""
    ex = EXERCISES[exercise]
    flag = lambda e: (data[6 + (e >> 3)] >> (e & 7)) & 1
    inv = lambda net, f: "!" + net if f else net
    design = [{"out": f"n{g}", "type": TYPES[data[g] % 6], "in": [inv(a, flag(2 * g)), inv(b, flag(2 * g + 1))]} for g, (a, b) in enumerate(WIRING)]
    inputs = [f"x{i}" for i in range(INPUTS)]
    original = {"inputs": inputs, "keys": [], "outputs": ["n4", "n5"], "gates": design}
    sites = list(range(12))
    for i in range(ex["keyGates"]):
        j = i + data[8 + i] % (12 - i)
        sites[i], sites[j] = sites[j], sites[i]
    chosen = sites[:ex["keyGates"]]
    key = [0] * ex["keyGates"]
    gates = []
    for gi, g in enumerate(design):
        ins = list(g["in"])
        for p in range(2):
            site = 2 * gi + p
            if site not in chosen:
                continue
            i = chosen.index(site)
            k = (data[14] >> i) & 1
            src = ins[p].lstrip("!")
            gates.append({"out": f"t{i}", "type": "XOR", "in": [src, f"k{i}"]})
            ins[p] = inv(f"t{i}", (1 if ins[p].startswith("!") else 0) ^ k)
            key[i] = k
        gates.append({"out": g["out"], "type": g["type"], "in": ins})
    keys = [f"k{i}" for i in range(ex["keyGates"])]
    outputs = ["n4", "n5"]
    if ex["sarlock"]:
        n = ex["sarlock"]
        ks = [(data[15] >> i) & 1 for i in range(n)]
        sk = [f"k{i}" for i in range(n)]
        gates += [{"out": f"c{i}", "type": "XNOR", "in": [f"x{i}", sk[i]]} for i in range(n)]
        gates.append({"out": "e", "type": "AND", "in": [f"c{i}" for i in range(n)]})
        gates.append({"out": "m", "type": "NAND", "in": [k if b else "!" + k for k, b in zip(sk, ks)]})
        gates.append({"out": "f", "type": "AND", "in": ["e", "m"]})
        gates.append({"out": "p", "type": "XOR", "in": ["n4", "f"]})
        keys += sk
        key += ks
        outputs = ["p", "n5"]
    locked = {"inputs": inputs, "keys": keys, "outputs": outputs, "gates": gates}
    return original, locked, key


def unlocks(original, locked, key):
    return all(evaluate(locked, x, key) == evaluate(original, x, []) for x in range(2 ** INPUTS))


class UnlockGame:
    """One game with a sticky-failure oracle.

    Your program never receives this object: run_game.py gives it an oracle
    with the methods netlist and query and nothing else, as the page does.
    """

    def __init__(self, exercise="xor-lock", random_bytes=None):
        if exercise not in EXERCISES:
            raise GameError("Unknown construction.")
        data = (random_bytes or secrets.token_bytes)(GAME_BYTES)
        if not isinstance(data, (bytes, bytearray)) or len(data) != GAME_BYTES:
            raise GameError("Random source returned an invalid byte string.")
        self._exercise = exercise
        self._original, self._locked, self._key = secret_of(exercise, bytes(data))
        self._budget = EXERCISES[exercise]["budget"]
        self._used = 0
        self._closed = False
        self._failure = None

    def _fail(self, error):
        if self._failure is None:
            self._failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self._failure

    def _check_open(self):
        if self._failure is not None:
            raise self._failure
        if self._closed:
            raise GameError(CLOSED_MESSAGE)

    def netlist(self, argument=None):
        """netlist() -> dict: the locked netlist and the query budget."""
        self._check_open()
        if not (argument is None or argument == []):
            return self._fail(GameError(NETLIST_MESSAGE))
        net = {k: [dict(g, **{"in": list(g["in"])}) for g in v] if k == "gates" else list(v) for k, v in self._locked.items()}
        net["budget"] = self._budget
        return net

    def query(self, x=None):
        """query(x) -> [y0, y1]: the activated chip's outputs on input x."""
        self._check_open()
        if type(x) is not int or not 0 <= x < 2 ** INPUTS:
            return self._fail(GameError(QUERY_MESSAGE))
        if self._used >= self._budget:
            return self._fail(GameError(budget_message(self._budget)))
        self._used += 1
        return evaluate(self._locked, x, self._key)

    def finish(self, answer):
        """Score once: True when the key unlocks the chip on all 32 inputs."""
        self._check_open()
        n = len(self._key)
        ok = type(answer) is dict and set(answer) == {"key"} and type(answer["key"]) is list and len(answer["key"]) == n and all(type(b) is int and b in (0, 1) for b in answer["key"])
        if not ok:
            self._fail(GameError(return_message(n)))
        self._closed = True
        return unlocks(self._original, self._locked, answer["key"])
