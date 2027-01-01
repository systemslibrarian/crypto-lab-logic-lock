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
    net = oracle.netlist()
    # net["inputs"], net["keys"], net["outputs"]: net names. net["budget"]: queries allowed.
    # net["gates"]: each {"out": name, "type": "AND"/"OR"/"NAND"/"NOR"/"XOR"/"XNOR", "in": [names]};
    #   "!n" reads net n inverted. evaluate(net, x, key) runs the netlist.
    # oracle.query(x) -> [y0, y1]: the activated chip's outputs on input x.
    y = oracle.query(0)
    # TODO: find a key with which the netlist behaves like the chip on EVERY input.
    return {"key": [0] * len(net["keys"])}
