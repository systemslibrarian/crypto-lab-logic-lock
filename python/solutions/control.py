FN = {
    "AND": lambda a: int(all(a)), "OR": lambda a: int(any(a)),
    "NAND": lambda a: int(not all(a)), "NOR": lambda a: int(not any(a)),
    "XOR": lambda a: sum(a) % 2, "XNOR": lambda a: 1 - sum(a) % 2,
}


def evaluate(net, x, key):
    """The netlist's outputs for input x (bit i of x is input i) and a key (a list of bits)."""
    v = {name: (x >> i) & 1 for i, name in enumerate(net["inputs"])}
    v.update(zip(net["keys"], key))
    for g in net["gates"]:
        ins = [1 - v[f[1:]] if f.startswith("!") else v[f] for f in g["in"]]
        v[g["out"]] = FN[g["type"]](ins)
    return tuple(v[o] for o in net["outputs"])


def recover(oracle) -> dict:
    # Control: the same loop, then simply the lowest-numbered key left.
    net = oracle.netlist()
    n = len(net["keys"])
    keys = [[(i >> j) & 1 for j in range(n)] for i in range(2 ** n)]
    table = [[evaluate(net, x, k) for x in range(32)] for k in keys]
    live = list(range(len(keys)))
    for _ in range(net["budget"]):
        dip = next((x for x in range(32) if len({table[k][x] for k in live}) > 1), None)
        if dip is None:
            break
        y = tuple(oracle.query(dip))
        live = [k for k in live if table[k][dip] == y]
    return {"key": keys[live[0]]}
