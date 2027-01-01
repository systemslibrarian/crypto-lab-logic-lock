import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from labkit import game as game_module  # noqa: E402
from labkit.game import (  # noqa: E402
    CLOSED_MESSAGE,
    EXERCISES,
    GAME_BYTES,
    NETLIST_MESSAGE,
    QUERY_MESSAGE,
    GameError,
    UnlockGame,
    budget_message,
    evaluate,
    return_message,
    secret_of,
    unlocks,
)

WORKED = (ROOT / "solutions" / "worked.py").read_text(encoding="utf-8")
CONTROL = (ROOT / "solutions" / "control.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "foundry.py").read_text(encoding="utf-8")
GOOD = "def recover(oracle):\n    net = oracle.netlist()\n    oracle.query(0)\n    return {'key': [0] * len(net['keys'])}\n"

# c17's truth table from the brief (acceptance check A): rows with N1 most significant, N22 N23.
KAT_A = "0001000100010000111111111111000000010001101110101111111111111010"


def byte(b):
    return lambda n: bytes((b * 37 + i * 11) % 256 for i in range(n))


def wins(exercise, source, games=range(4)):
    with run_game.Runner(source) as runner:
        return sum(runner.play(UnlockGame(exercise, byte(g)))[0] for g in games)


def play(source, exercise="xor-lock", b=0):
    return run_game.play(source, exercise, UnlockGame(exercise, byte(b)))


def load(source):
    namespace = {"__name__": "program"}
    exec(source, namespace)
    return namespace["recover"]


class Replay:
    """An oracle that replays a game the page recorded, checking each query."""

    def __init__(self, test, net, queries):
        self.test, self.net, self.queries = test, net, list(queries)

    def netlist(self):
        return self.net

    def query(self, x):
        q = self.queries.pop(0)
        self.test.assertEqual(x, q["x"])
        return q["y"]


class KitTests(unittest.TestCase):
    def test_shared_browser_python_fixtures(self):
        data = json.loads((ROOT / "fixtures" / "cases.json").read_text(encoding="utf-8"))
        self.assertEqual(len(data["cases"]), 6)
        worked, control = load(WORKED), load(CONTROL)
        for case in data["cases"]:
            raw = bytes.fromhex(case["bytes"])
            original, locked, key = secret_of(case["exercise"], raw)
            # The kit's own builder gives the netlist the page built from the same bytes.
            self.assertEqual(dict(locked, budget=EXERCISES[case["exercise"]]["budget"]), case["netlist"], case["exercise"])
            self.assertEqual(key, case["inserted"])
            for name, program in (("worked", worked), ("control", control)):
                rec = case[name]
                self.assertEqual(program(Replay(self, case["netlist"], rec["queries"]))["key"], rec["key"], name)
                self.assertEqual(unlocks(original, locked, rec["key"]), rec["won"], name)

    def test_c17_wiring_with_nand_gates_is_c17(self):
        # With every gate a NAND and no inversion, the secret circuit is c17 itself (inputs x0..x4 = N1 N2 N3 N6 N7).
        data = bytes([2] * 6 + [0] * 10)
        original, _, _ = secret_of("xor-lock", data)
        table = "".join("".join(map(str, evaluate(original, sum(b << i for i, b in enumerate(int(c) for c in format(r, "05b"))), []))) for r in range(32))
        self.assertEqual(table, KAT_A)

    def test_the_netlist_hides_each_key_bit(self):
        for g in range(5):
            data = bytearray(byte(g)(GAME_BYTES))
            _, locked, key = secret_of("xor-lock", bytes(data))
            sites = list(range(12))
            for i in range(6):
                j = i + data[8 + i] % (12 - i)
                sites[i], sites[j] = sites[j], sites[i]
            for i in range(6):
                flipped = bytearray(data)
                flipped[14] ^= 1 << i
                flipped[6 + (sites[i] >> 3)] ^= 1 << (sites[i] & 7)
                o2, l2, k2 = secret_of("xor-lock", bytes(flipped))
                self.assertEqual(l2, locked)
                self.assertEqual(k2[i], 1 - key[i])
                self.assertTrue(unlocks(o2, l2, k2))

    def test_worked_program_wins_exactly_as_predicted(self):
        for exercise in EXERCISES:
            self.assertEqual(wins(exercise, WORKED), 4, exercise)
        self.assertEqual(wins("xor-lock", CONTROL), 4)

    def test_control_wins_sarlock_exactly_when_ks_is_at_most_8(self):
        control = load(CONTROL)
        base = bytearray(byte(7)(GAME_BYTES))
        won = 0
        for ks in range(16):
            data = bytearray(base)
            data[15] = ks
            g = UnlockGame("sarlock", lambda n, d=bytes(data): d)
            result = g.finish(control(g))
            self.assertEqual(result, ks <= 8, ks)
            won += result
        self.assertEqual(won, 9)

    def test_queries_budget_answers_and_sticky_failure(self):
        for bad in (-1, 32, 1.5, "3", [3], None, True):
            g = UnlockGame("xor-lock", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(QUERY_MESSAGE)):
                g.query(bad)
            with self.assertRaisesRegex(GameError, re.escape(QUERY_MESSAGE)):
                g.query(0)
        g = UnlockGame("sarlock", byte(1))
        for x in range(8):
            g.query(x)
        with self.assertRaisesRegex(GameError, re.escape(budget_message(8))):
            g.query(8)
        with self.assertRaisesRegex(GameError, re.escape(budget_message(8))):
            g.finish({"key": [0, 0, 0, 0]})
        with self.assertRaisesRegex(GameError, re.escape(NETLIST_MESSAGE)):
            UnlockGame("xor-lock", byte(1)).netlist([1])
        for answer in (None, 5, {"key": [0, 0, 0]}, {"key": [0, 0, 0, 2]}, {"key": "0000"}, {"key": [0, 0, 0, True]}, {"k": [0, 0, 0, 0]}, {"key": [0, 0, 0, 0], "x": 1}):
            g = UnlockGame("sarlock", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(return_message(4)), msg=repr(answer)):
                g.finish(answer)
        done = UnlockGame("sarlock", byte(1))
        done.finish({"key": [0, 0, 0, 0]})
        with self.assertRaisesRegex(GameError, CLOSED_MESSAGE):
            done.query(0)
        with self.assertRaisesRegex(GameError, "Unknown construction"):
            UnlockGame("camo", byte(1))
        net = UnlockGame("sarlock", byte(1)).netlist()
        self.assertEqual(net["budget"], 8)
        self.assertEqual(net["keys"], ["k0", "k1", "k2", "k3"])

    def test_secrets_come_from_the_secrets_module(self):
        with mock.patch.object(game_module.secrets, "token_bytes", wraps=game_module.secrets.token_bytes) as source:
            UnlockGame("xor-lock")
        source.assert_called_once_with(GAME_BYTES)

    def test_oracle_offers_netlist_and_query_and_nothing_else(self):
        probe = (
            "def recover(oracle):\n"
            "    assert dir(oracle) == ['netlist', 'query'], dir(oracle)\n"
            "    assert repr(oracle) == '<oracle: netlist, query>', repr(oracle)\n"
            "    for name in ('_key', '_locked', '_original', 'finish', '_used', 'game', '__dict__'):\n"
            "        try:\n"
            "            getattr(oracle, name)\n"
            "        except AttributeError:\n"
            "            pass\n"
            "        else:\n"
            "            raise RuntimeError('the oracle has ' + name)\n"
            "    net = oracle.netlist()\n"
            "    return {'key': [0] * len(net['keys'])}\n"
        )
        play(probe)

    def test_the_game_is_not_in_the_program_process(self):
        search = (
            "import gc, sys\n"
            "def is_game(value):\n"
            "    if type(value).__name__ == 'UnlockGame':\n"
            "        return True\n"
            "    # The game's state: _key is a list of six ints. (Python 3.14 keeps a dict of interned\n"
            "    # names, '_key' -> '_key', which a test on the keys alone mistakes for the game.)\n"
            "    v = value.get('_key') if type(value) is dict else None\n"
            "    return type(v) is list and len(v) == 6 and all(type(x) is int for x in v)\n"
            "def recover(oracle):\n"
            "    if any(is_game(value) for value in gc.get_objects()):\n"
            "        raise RuntimeError('found the game with gc')\n"
            "    frame = sys._getframe()\n"
            "    while frame is not None:\n"
            "        if any(is_game(value) for value in frame.f_locals.values()):\n"
            "            raise RuntimeError('found the game on the call stack')\n"
            "        frame = frame.f_back\n"
            "    return {'key': [0] * 6}\n"
        )
        play(search)
        namespace = {"__name__": "search"}
        exec(search, namespace)
        game = UnlockGame("xor-lock", byte(1))
        with self.assertRaisesRegex(RuntimeError, "found the game"):
            namespace["recover"](game)
        self.assertIsNotNone(game)

    def test_reading_or_changing_the_game_is_an_error_not_a_win(self):
        for source, message in (
            ("def recover(oracle):\n    return oracle.key\n", "The oracle has no method 'key'. This game offers: netlist, query."),
            ("def recover(oracle):\n    oracle._used = 0\n    return {}\n", "The oracle is read-only."),
            ("def recover(oracle):\n    return oracle.finish({})\n", "The oracle has no method 'finish'. This game offers: netlist, query."),
        ):
            with self.assertRaisesRegex(run_game.GameStopped, re.escape(message), msg=source):
                play(source)

    def test_caught_misuse_still_ends_the_game(self):
        caught = "def recover(oracle):\n{before}    try:\n        {call}\n    except Exception:\n        pass\n    return {{'key': [0] * 4}}\n"
        for before, call, message in (
            ("", "oracle.query('1')", QUERY_MESSAGE),
            ("", "oracle.query(99)", QUERY_MESSAGE),
            ("    for x in range(8):\n        oracle.query(x)\n", "oracle.query(9)", budget_message(8)),
        ):
            source = caught.format(before=before, call=call)
            game = UnlockGame("sarlock", byte(1))
            with self.assertRaisesRegex(GameError, re.escape(message), msg=source):
                run_game.play(source, "sarlock", game)
            with self.assertRaises(GameError):
                game.finish({"key": [0, 0, 0, 0]})

    def test_answers_travel_as_on_the_page(self):
        for answer, message in (("{'k': [0]}", return_message(6)), ("[0] * 6", return_message(6)), ("{'key': [0] * 5}", return_message(6)),
                                ("{'key': [0.0] * 6}", return_message(6)), ("None", "without returning anything")):
            with self.assertRaisesRegex(GameError, re.escape(message), msg=answer):
                play(f"def recover(oracle):\n    oracle.query(0)\n    return {answer}\n")

    def test_async_programs_must_await(self):
        awaited = "async def recover(oracle):\n    net = await oracle.netlist()\n    await oracle.query(1)\n    return {'key': [0] * len(net['keys'])}\n"
        forgotten = "async def recover(oracle):\n    oracle.query(1)\n    return {'key': [0] * 6}\n"
        play(awaited)
        with self.assertRaisesRegex(GameError, "Await every oracle call"):
            play(forgotten)

    def test_exit_is_an_error(self):
        with self.assertRaisesRegex(GameError, "exit"):
            play("def recover(oracle):\n    raise SystemExit(0)\n")
        with self.assertRaisesRegex(GameError, "ended its Python process"):
            play("import os\ndef recover(oracle):\n    os._exit(0)\n")

    def test_a_game_has_a_time_limit(self):
        self.assertEqual(run_game.TIME_LIMIT, 4.0)
        with self.assertRaisesRegex(GameError, "took longer than 0.5 seconds"):
            run_game.play("import time\ndef recover(oracle):\n    time.sleep(3)\n    return {}\n", "xor-lock", UnlockGame("xor-lock", byte(1)), time_limit=0.5)

    def test_run_game_command(self):
        def command(*arguments):
            return subprocess.run([sys.executable, "run_game.py", *arguments], cwd=ROOT, capture_output=True, text=True, timeout=120)

        done = command("solutions/worked.py", "--exercise", "sarlock", "--trials", "5")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("sarlock: 5/5 chips unlocked", done.stdout)
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text("def recover(oracle) -> dict:\n    return oracle.key\n", encoding="utf-8")
            refused = command(str(cheat), "--exercise", "xor-lock", "--trials", "5")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("game 1: error: The oracle has no method 'key'", refused.stdout)
        self.assertIn("gives no success rate", refused.stdout)
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(run_game.main([str(ROOT / "starters" / "foundry.py"), "--trials", "3"]), 0)
        self.assertEqual(len([line for line in out.getvalue().splitlines() if line.startswith("game ")]), 3)


if __name__ == "__main__":
    unittest.main()
