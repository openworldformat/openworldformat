"""The authoring outcome suite (conformance/authoring/cases.json) through
this reference's ``ingest``: each batch over the base world, and what must
come back — mirrors rust/tests/authoring_outcomes.rs, the normative
runner. ``ops[].path`` is a JSON pointer into the committed op,
``world[].path`` one into the named entity, ``manifest[].path`` one into
the world as its manifest; ``undo_last`` checks the world after the
inverse of the batch's last op; numbers compare by value."""

import json
import re
import unittest
from pathlib import Path

from openworldformat import compute_inverse, fold_log, ingest, parse_log_line, parse_manifest, to_manifest

ROOT = Path(__file__).resolve().parents[2]
SUITE = json.loads((ROOT / "conformance" / "authoring" / "cases.json").read_text())


MISSING = object()
"""What ``at`` returns for a path that leads nowhere — distinct from a JSON null."""

INDEX = re.compile(r"(0|[1-9][0-9]*)")


def at(value, pointer: str):
    """A JSON pointer into a value (``/a/0/b``), or MISSING where it leads
    nowhere. An array segment is a non-negative integer with no sign and no
    leading zero; a JSON null at the path is a value."""
    node = value
    for raw in pointer.split("/")[1:]:
        key = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(node, list):
            if not INDEX.fullmatch(key) or int(key) >= len(node):
                return MISSING
            node = node[int(key)]
        elif isinstance(node, dict) and key in node:
            node = node[key]
        else:
            return MISSING
    return node


def same(a, b) -> bool:
    """Numbers compare by value — the suite writes 2, a float field reads back 2.0."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= 1e-6 * max(abs(a), abs(b), 1.0)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    return a == b


KNOWN = {"result", "errors_contain", "warnings", "warnings_contain", "spawned", "ops", "world", "manifest", "undo_last"}


def entry(revision: int, ops: list) -> dict:
    """A log entry holding ``ops``, read the way a log line is."""
    return parse_log_line(json.dumps({"revision": revision, "ops": ops}))


class AuthoringOutcomesTest(unittest.TestCase):
    def implemented(self, name: str, expect: dict) -> None:
        """The ``expect`` members this runner implements, and their shapes: a
        case with any other member, a member of the wrong shape, or a member
        its result never reads fails rather than passing unread."""

        def shape(ok: bool, what: str) -> None:
            self.assertTrue(ok, f"{name}: {what}")

        def pointer(p) -> bool:
            return isinstance(p, str) and (p == "" or p.startswith("/"))

        def array_of(where: str, value, predicate) -> None:
            if value is MISSING:
                return
            shape(isinstance(value, list), f"{where} is not an array")
            for i, p in enumerate(value):
                shape(predicate(p), f"{where}[{i}] is not of its shape")

        def world_predicate(p) -> bool:
            if not isinstance(p, dict) or not isinstance(p.get("entity"), str):
                return False
            if p.get("absent") is True:
                return "path" not in p and "equals" not in p
            return "absent" not in p and pointer(p.get("path")) and "equals" in p

        def manifest_predicate(p) -> bool:
            return isinstance(p, dict) and pointer(p.get("path")) and "equals" in p

        def op_predicate(p) -> bool:
            op = p.get("op") if isinstance(p, dict) else None
            return isinstance(op, int) and not isinstance(op, bool) and op >= 0 and manifest_predicate(p)

        shape(isinstance(expect, dict), "expect is not an object")
        for key in expect:
            shape(key in KNOWN, f"expect.{key} is not a member this runner implements")
        shape(expect.get("result") in ("committed", "refused"), "expect.result is neither committed nor refused")
        unread = ["errors_contain"] if expect["result"] == "committed" else [
            "ops", "spawned", "warnings", "warnings_contain", "undo_last"]
        for key in unread:
            shape(key not in expect, f"expect.{key} is never read on a {expect['result']} case")
        array_of("expect.errors_contain", expect.get("errors_contain", MISSING), lambda p: isinstance(p, str))
        array_of("expect.warnings", expect.get("warnings", MISSING), lambda p: isinstance(p, str))
        array_of("expect.warnings_contain", expect.get("warnings_contain", MISSING), lambda p: isinstance(p, str))
        array_of("expect.world", expect.get("world", MISSING), world_predicate)
        array_of("expect.manifest", expect.get("manifest", MISSING), manifest_predicate)
        array_of("expect.ops", expect.get("ops", MISSING), op_predicate)
        if "spawned" in expect:
            spawned = expect["spawned"]
            shape(
                isinstance(spawned, dict)
                and all(isinstance(v, int) and not isinstance(v, bool) for v in spawned.values()),
                "expect.spawned is not an object of ids",
            )
        if "undo_last" in expect:
            undo = expect["undo_last"]
            shape(isinstance(undo, dict), "expect.undo_last is not an object")
            for key in undo:
                shape(key in ("world", "manifest"), f"expect.undo_last.{key} is not a member this runner implements")
            array_of("expect.undo_last.world", undo.get("world", MISSING), world_predicate)
            array_of("expect.undo_last.manifest", undo.get("manifest", MISSING), manifest_predicate)

    def check_manifest(self, name: str, state: dict, predicates: list, where: str) -> None:
        manifest = json.loads(json.dumps(to_manifest(state)))
        for p in predicates:
            got = at(manifest, p["path"])
            self.assertIsNot(got, MISSING, f"{name} ({where}): the manifest has nothing at {p['path']}")
            self.assertTrue(
                same(got, p["equals"]),
                f"{name} ({where}): the manifest at {p['path']} is {got!r}, expected {p['equals']!r}",
            )

    def check_world(self, name: str, state: dict, predicates: list) -> None:
        for p in predicates:
            entity_name = p["entity"]
            id_ = state["name_to_id"].get(entity_name)
            if p.get("absent"):
                self.assertIsNone(id_, f"{name}: entity '{entity_name}' should be absent")
                continue
            self.assertIsNotNone(id_, f"{name}: no entity '{entity_name}'")
            entity = state["by_id"][id_]
            got = at(entity, p["path"])
            self.assertIsNot(got, MISSING, f"{name}: '{entity_name}' has nothing at {p['path']}: {entity}")
            self.assertTrue(
                same(got, p["equals"]),
                f"{name}: '{entity_name}' at {p['path']} is {got!r}, expected {p['equals']!r}",
            )

    def test_authoring_outcomes_hold(self):
        base = fold_log(parse_manifest(json.dumps(SUITE["base"])), [])
        self.assertTrue(SUITE["cases"])
        for case in SUITE["cases"]:
            name, expect = case["name"], case["expect"]
            self.implemented(name, expect)
            done = ingest(base, case["batch"])
            if expect["result"] == "committed":
                self.assertTrue(done["ok"], f"{name}: refused: {done.get('errors')}")
                self.assertNotIn("errors_contain", expect, f"{name}: committed, but the suite expects an error")
                if "warnings" in expect:
                    self.assertEqual(done["warnings"], expect["warnings"], f"{name}: warnings")
                for want in expect.get("warnings_contain", []):
                    self.assertTrue(
                        any(want in w for w in done["warnings"]),
                        f"{name}: no warning contains {want!r}: {done['warnings']}",
                    )
                for n, id_ in (expect.get("spawned") or {}).items():
                    self.assertEqual(done["spawned"].get(n), id_, f"{name}: spawned {n} -> {done['spawned']}")
                for p in expect.get("ops", []):
                    op = done["ops"][p["op"]]
                    got = at(op, p["path"])
                    self.assertIsNot(got, MISSING, f"{name}: op {p['op']} has nothing at {p['path']}: {op}")
                    self.assertTrue(
                        same(got, p["equals"]),
                        f"{name}: op {p['op']} at {p['path']} is {got!r}, expected {p['equals']!r}",
                    )
                self.check_world(name, done["state"], expect.get("world", []))
                self.check_manifest(name, done["state"], expect.get("manifest", []), "ingested")
                folded = fold_log(SUITE["base"], [entry(1, done["ops"])])
                self.check_manifest(name, folded, expect.get("manifest", []), "folded")
                if "undo_last" in expect:
                    undo = expect["undo_last"]
                    before = fold_log(SUITE["base"], [entry(1, done["ops"][:-1])])
                    inverse = compute_inverse(done["ops"][-1], before)
                    undone = fold_log(to_manifest(done["state"]), [entry(2, [inverse])])
                    self.check_world(f"{name} (undo_last)", undone, undo.get("world", []))
                    self.check_manifest(name, undone, undo.get("manifest", []), "undo_last")
            else:
                self.assertFalse(done["ok"], f"{name}: committed, expected refused")
                for want in expect.get("errors_contain", []):
                    self.assertTrue(
                        any(want in e for e in done["errors"]),
                        f"{name}: no error contains {want!r}: {done['errors']}",
                    )
                self.check_world(name, base, expect.get("world", []))
                self.check_manifest(name, base, expect.get("manifest", []), "base")
                self.assertNotIn("undo_last", expect, f"{name}: a refused batch has nothing to undo")


if __name__ == "__main__":
    unittest.main()
