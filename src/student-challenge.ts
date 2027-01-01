import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { createUnlockGame, EXERCISES, type ExerciseId, type UnlockAnswer } from './challenge/unlock-game';
import { withReading } from './reading';

const PYTHON_EVALUATE = `FN = {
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
`;

export const PYTHON_WORKED = `${PYTHON_EVALUATE}

def recover(oracle) -> dict:
    net = oracle.netlist()
    n = len(net["keys"])
    keys = [[(i >> j) & 1 for j in range(n)] for i in range(2 ** n)]
    table = [[evaluate(net, x, k) for x in range(32)] for k in keys]
    live = list(range(len(keys)))
    for _ in range(net["budget"]):
        # A distinguishing input: one on which two remaining keys disagree.
        dip = next((x for x in range(32) if len({table[k][x] for k in live}) > 1), None)
        if dip is None:
            break
        y = tuple(oracle.query(dip))
        live = [k for k in live if table[k][dip] == y]
    if len({tuple(table[k]) for k in live}) > 1:
        # Out of queries: take the remaining key nearest all the others.
        def spread(k):
            return sum(table[k][x] != table[o][x] for o in live for x in range(32))
        live = [min(live, key=spread)]
    return {"key": keys[live[0]]}
`;

export const PYTHON_CONTROL = `${PYTHON_EVALUATE}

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
`;

export const PYTHON_STARTER = `${PYTHON_EVALUATE}

def recover(oracle) -> dict:
    net = oracle.netlist()
    # net["inputs"], net["keys"], net["outputs"]: net names. net["budget"]: queries allowed.
    # net["gates"]: each {"out": name, "type": "AND"/"OR"/"NAND"/"NOR"/"XOR"/"XNOR", "in": [names]};
    #   "!n" reads net n inverted. evaluate(net, x, key) runs the netlist.
    # oracle.query(x) -> [y0, y1]: the activated chip's outputs on input x.
    y = oracle.query(0)
    # TODO: find a key with which the netlist behaves like the chip on EVERY input.
    return {"key": [0] * len(net["keys"])}
`;

const JS_EVALUATE = `const FN = { AND: (a) => +a.every(Boolean), OR: (a) => +a.some(Boolean), NAND: (a) => +!a.every(Boolean), NOR: (a) => +!a.some(Boolean), XOR: (a) => (a[0] ^ a[1]), XNOR: (a) => 1 ^ a[0] ^ a[1] };
function evaluate(net, x, key) {
  const v = {};
  net.inputs.forEach((n, i) => { v[n] = (x >> i) & 1; });
  net.keys.forEach((n, i) => { v[n] = key[i]; });
  for (const g of net.gates) v[g.out] = FN[g.type](g.in.map((f) => (f[0] === '!' ? 1 - v[f.slice(1)] : v[f])));
  return net.outputs.map((o) => v[o]).join('');
}`;
const JS_LOOP = `  const net = await oracle.netlist();
  const n = net.keys.length;
  const keys = Array.from({ length: 2 ** n }, (_, i) => Array.from({ length: n }, (_, j) => (i >> j) & 1));
  const table = keys.map((k) => Array.from({ length: 32 }, (_, x) => evaluate(net, x, k)));
  let live = keys.map((_, i) => i);
  for (let q = 0; q < net.budget; q++) {
    const dip = [...Array(32).keys()].find((x) => new Set(live.map((k) => table[k][x])).size > 1);
    if (dip === undefined) break;
    const y = (await oracle.query(dip)).join('');
    live = live.filter((k) => table[k][dip] === y);
  }`;
const JS_WORKED = `${JS_EVALUATE}
async function recover(oracle) {
${JS_LOOP}
  const spread = (k) => live.reduce((s, o) => s + table[k].filter((r, x) => r !== table[o][x]).length, 0);
  const best = live.reduce((b, k) => (spread(k) < spread(b) ? k : b), live[0]);
  return { key: keys[best] };
}`;
const JS_CONTROL = `${JS_EVALUATE}
async function recover(oracle) {
${JS_LOOP}
  return { key: keys[live[0]] };
}`;
const starter = `async function recover(oracle) {
  const net = await oracle.netlist();
  await oracle.query(0);
  return { key: net.keys.map(() => 0) };
}`;

const apiHint = 'async function recover(oracle) returns { key }, a list of bits. await oracle.netlist() gives the locked netlist; await oracle.query(x) gives the chip’s outputs on input x.';
const pythonApiHint = 'def recover(oracle) -> dict: return {"key": [bits]}, one 0 or 1 per key input, k0 first. oracle.netlist() returns {"inputs", "keys", "outputs", "gates", "budget"}; oracle.query(x), x an integer from 0 to 31 whose bit i is input i, returns [y0, y1] and counts against the budget.';

const QUICK_REFERENCE: readonly [string, string][] = [
  ['Follow the starter', 'Your function is <code>def recover(oracle) -&gt; dict</code>. It returns <code>{"key": [...]}</code>: one bit per key input, k0 first.'],
  ['Synchronous functions', 'Call the oracle without <code>await</code>: <code>y = oracle.query(5)</code>. A program that starts with <code>async def</code> must write <code>await oracle.query(5)</code>.'],
  ['Return shapes', '<code>oracle.netlist()</code> is a dict of lists of strings; <code>oracle.query(x)</code> is a list <code>[y0, y1]</code> of 0s and 1s. The starter’s <code>evaluate(net, x, key)</code> runs the netlist.'],
  ['Bytes:', ''],
  ['Helpers:', ''],
  ['Compare bytes', ''],
];

function adaptQuickReference(panel: HTMLElement): void {
  const helpers = panel.querySelector<HTMLElement>('#student-python-helpers-help');
  if (helpers) {
    helpers.textContent = 'This game deals in bits and net names, not bytes. The byte helpers the shared workspace offers are not needed here.';
    helpers.dataset.labReference = 'logic-lock';
  }
  for (const item of panel.querySelectorAll<HTMLLIElement>('#student-python-reference li')) {
    const text = item.textContent ?? '';
    const match = QUICK_REFERENCE.find(([start]) => text.startsWith(start));
    if (!match) continue;
    if (match[1]) {
      item.innerHTML = match[1];
      item.dataset.labReference = 'logic-lock';
    } else item.remove();
  }
}

const EXPLAIN: Readonly<Record<ExerciseId, { best: string; why: string; control: string }>> = {
  'xor-lock': {
    best: '100%',
    why: 'The loop is the SAT attack with every key listed instead of a solver. A distinguishing input is never one already asked, so at most 32 queries leave only keys that behave alike — and any of them unlocks the chip.',
    control: 'Success 100%: the loop alone already finishes within 32 queries.',
  },
  sarlock: {
    best: '100%',
    why: 'Each wrong SARLock key is wrong on one comparator pattern, so the loop needs 15 queries and has 8. But the netlist gives the key away: every wrong key differs from the correct one on 2 rows and from each other on 4, so the correct key is the one nearest all the others.',
    control: 'Success 9 in 16: the loop rules out the wrong keys 0, 1, 2, … in order; after 8 queries the lowest key left is the correct one exactly when that key is 8 or less.',
  },
};

function exercise(id: ExerciseId): StudentExercise<UnlockAnswer> {
  const ex = EXERCISES[id];
  const e = EXPLAIN[id];
  return {
    id,
    label: ex.label,
    description: `You are the foundry. Each game makes a new secret circuit with c17’s wiring and random gates, locks it ${id === 'xor-lock' ? 'with six XOR key gates whose bits the netlist does not show' : 'with a 4-bit SARLock block on its first output'}, and gives you the netlist and the working chip, with ${ex.budget} queries. Return a key that unlocks it.`,
    inputHint: 'oracle.netlist() gives the locked netlist and the budget; oracle.query(x) gives the activated chip’s two outputs on input x.',
    apiHint,
    metric: {
      kind: 'recovery',
      explanation: `Success rate = games in which your key makes the netlist compute the secret circuit on all 32 inputs ÷ games. Any such key wins, not only the inserted one. Each game draws a new circuit and key. The 95% interval is the Wilson interval. The best possible success here is ${e.best}.`,
    },
    card: withReading('challenge', {
      construction: ex.label,
      game: 'The secret circuit is c17’s wiring with each of the six gates an AND, OR, NAND, NOR, XOR or XNOR, and each gate input possibly inverted, all drawn at random, so you cannot know its function. The netlist is exactly what the foundry would receive.',
      budget: `${ex.budget} calls of oracle.query in each game; oracle.netlist as often as you like.`,
      predict: 'Before you run: how many queries does the distinguishing-input loop need on each exercise, and can you win the SARLock exercise with fewer?',
    }),
    starter,
    python: { starter: PYTHON_STARTER, apiHint: pythonApiHint },
    worked: {
      source: JS_WORKED,
      pythonSource: PYTHON_WORKED,
      title: 'Distinguishing inputs, then the nearest key',
      prediction: `Success ${e.best}.`,
      explanation: e.why,
      extension: {
        source: JS_CONTROL,
        pythonSource: PYTHON_CONTROL,
        title: 'Control: the loop alone',
        prediction: e.control,
        explanation: 'The control shows what the chip alone can tell you within the budget: on SARLock, not enough.',
      },
    },
    createGame: () => createUnlockGame(id),
  };
}

export const unlockExercises: readonly StudentExercise<UnlockAnswer>[] = (Object.keys(EXERCISES) as ExerciseId[]).map(exercise);

export function mountUnlockChallenge(panel: HTMLElement): void {
  mountStudentWorkspace(panel, {
    exercises: unlockExercises,
    kind: 'Recover',
    level: 'Advanced',
    goal: 'Play the foundry: write a Python program that recovers a working key for a locked chip from its netlist and a limited number of queries to one activated chip.',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    intro: 'Logic locking hides a circuit’s function behind a key. You hold the locked netlist and a working chip. Ask the chip well-chosen questions — distinguishing inputs — and keep only the keys that agree with its answers. In the second exercise a point-function block makes the chip slow to question; find another way.',
    rules: 'Your program may call oracle.netlist() freely and oracle.query(x) up to the budget, with x an integer from 0 to 31, and must return {"key": [bits]} with one bit per key input. You win when that key unlocks the chip on all 32 inputs. A query over budget, a bad input, a malformed answer, an error or a timeout stops the whole batch.',
    runtimeHint: 'Each game runs your program again from the start, with a new secret circuit and key. Python runs in a separate worker. A game that takes longer than 4 seconds stops the worker; the next Run starts a new one.',
    traceHint: 'The record shows, for each game, every input you queried and the chip’s answer.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Before running, predict how many queries the distinguishing-input loop needs on each exercise.',
        'Run the starter, the worked program and the control on both exercises. Do the results match your predictions?',
        'Explain why a wrong SARLock key is hard to catch with queries and easy to catch in the netlist.',
        'Exhibit 05 strips the same block with no chip at all. Say what a designer would have to hide to stop both attacks.',
      ],
      handIn: 'Hand in your Python program, your predictions, the measured success rates, and one paragraph on what a query can and cannot tell the foundry.',
      link: { href: 'https://github.com/systemslibrarian/crypto-lab-logic-lock/blob/main/docs/attack-challenge.md', label: 'Instructor and student worksheet' },
    },
    defaultTrials: 16,
    maxTrials: 1000,
    pythonKit: { href: 'logic-lock-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'logic-lock-foundry-experiment.json',
    onMount: adaptQuickReference,
  });
}
