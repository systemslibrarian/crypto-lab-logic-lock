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

// JavaScript versions, kept short: this Challenge is Python-only, so they are never shown.
const JS_LOOP = `const F={AND:a=>+a.every(Boolean),OR:a=>+a.some(Boolean),NAND:a=>+!a.every(Boolean),NOR:a=>+!a.some(Boolean),XOR:a=>a[0]^a[1],XNOR:a=>1^a[0]^a[1]};
function ev(n,x,k){const v={};n.inputs.forEach((m,i)=>v[m]=(x>>i)&1);n.keys.forEach((m,i)=>v[m]=k[i]);for(const g of n.gates)v[g.out]=F[g.type](g.in.map(f=>f[0]==='!'?1-v[f.slice(1)]:v[f]));return n.outputs.map(o=>v[o]).join('')}
async function loop(o){const n=await o.netlist(),L=n.keys.length,K=[...Array(2**L)].map((_,i)=>[...Array(L)].map((_,j)=>(i>>j)&1)),T=K.map(k=>[...Array(32)].map((_,x)=>ev(n,x,k)));let live=K.map((_,i)=>i);
for(let q=0;q<n.budget;q++){const d=[...Array(32).keys()].find(x=>new Set(live.map(k=>T[k][x])).size>1);if(d===undefined)break;const y=(await o.query(d)).join('');live=live.filter(k=>T[k][d]===y)}return{K,T,live}}`;
const JS_WORKED = `${JS_LOOP}
async function recover(o){const{K,T,live}=await loop(o);const s=k=>live.reduce((t,p)=>t+T[k].filter((r,x)=>r!==T[p][x]).length,0);return{key:K[live.reduce((b,k)=>s(k)<s(b)?k:b,live[0])]}}`;
const JS_CONTROL = `${JS_LOOP}
async function recover(o){const{K,live}=await loop(o);return{key:K[live[0]]}}`;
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
    why: 'The SAT attack with every key listed instead of a solver. A distinguishing input is never asked twice, so within 32 queries only keys that behave alike remain, and any of them unlocks the chip.',
    control: 'Success 100%: the loop alone already finishes within 32 queries.',
  },
  sarlock: {
    best: '100%',
    why: 'The loop needs 15 queries and has 8. But the netlist gives the key away: a wrong key differs from the correct one on 2 rows and from another wrong key on 4, so the correct key is nearest all the others.',
    control: 'Success 9 in 16: the loop rules out keys 0, 1, 2, … in order, so after 8 queries the lowest key left is correct exactly when it is 8 or less.',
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
      game: 'The secret circuit is c17’s wiring with random gate functions and input inversions, so you cannot know its function. The netlist is what the foundry would receive.',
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
        explanation: 'What the chip alone tells you within the budget: on SARLock, not enough.',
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
    intro: 'Logic locking hides a circuit’s function behind a key. You hold the locked netlist and a working chip. Ask it well-chosen questions — distinguishing inputs — and keep only the keys that agree. In the second exercise a point-function block makes the chip slow to question; find another way.',
    rules: 'Your program may call oracle.netlist() freely and oracle.query(x) up to the budget, with x an integer from 0 to 31, and must return {"key": [bits]} with one bit per key input. You win when that key unlocks the chip on all 32 inputs. A query over budget, a bad input, a malformed answer, an error or a timeout stops the whole batch.',
    runtimeHint: 'Each game runs your program afresh, with a new secret circuit and key, in a separate Python worker. A game over 4 seconds stops the worker; the next Run starts a new one.',
    traceHint: 'The record shows, for each game, every input you queried and the chip’s answer.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Before running, predict how many queries the distinguishing-input loop needs on each exercise.',
        'Run the starter, the worked program and the control on both exercises. Do the results match your predictions?',
        'Explain why a wrong SARLock key is hard to catch with queries and easy to catch in the netlist.',
        'Exhibit 05 strips the same block with no chip. Say what a designer would have to hide to stop both attacks.',
      ],
      handIn: 'Hand in your program, predictions, measured success rates, and a paragraph on what a query can and cannot tell the foundry.',
      link: { href: 'https://github.com/systemslibrarian/crypto-lab-logic-lock/blob/main/docs/attack-challenge.md', label: 'Instructor and student worksheet' },
    },
    defaultTrials: 16,
    maxTrials: 1000,
    pythonKit: { href: 'logic-lock-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'logic-lock-foundry-experiment.json',
    onMount: adaptQuickReference,
  });
}
