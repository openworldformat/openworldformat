"""The ext-cast implementing authority (spec/extensions/cast.md, "Intake"):
the block read as the extension schema pins it, a relationship to the
entity itself, a ``to`` inside a creation's part or an override patch, and
the two warnings — on a ``to`` the batch's delete left dangling (an entity
the batch made and deleted again included), and on a relationship an edit
writes to an entity number that no entity holds — each given once, on that
batch alone. The suite's cases are in conformance/authoring/cases.json, run
by test_authoring_outcomes.py; these are the edges around them."""

import copy
import json
import unittest

from openworldformat import fold_log, ingest, parse_manifest


def yard(extra=()):
    """A ground, a crate with an apple on it, a lamp, and a keeper whose
    block names the crate and the apple."""
    manifest = {
        "version": 3,
        "meta": {"name": "cast-edges"},
        "entities": [
            {"id": 1, "name": "ground", "shape": {"Plane": {"x": 20, "z": 20}}},
            {"id": 2, "name": "crate", "shape": {"Cuboid": {"x": 1, "y": 1, "z": 1}}},
            {"id": 3, "name": "apple", "parent": 2, "shape": {"Sphere": {"radius": 0.1}}},
            {"id": 4, "name": "lamp", "shape": {"Cylinder": {"radius": 0.1, "height": 1}}},
            {"id": 5, "name": "keeper", "ext-cast": {"role": "yard keeper", "relationships": [
                {"to": 2, "kind": "looks after"}, {"to": 3, "kind": "guards"}]}},
            *extra,
        ],
        "next_entity_id": 10,
    }
    return fold_log(parse_manifest(json.dumps(manifest)), [])


def modify_lamp(block):
    return [{"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": block}}}]


def cast_warnings(warnings):
    return [w for w in warnings if "ext-cast relationship" in w]


def gone(holder, to):
    """The receipt's warning on a ``to`` the batch deleted."""
    return (f"Entity '{holder}' has an ext-cast relationship to entity {to}, which this batch deleted "
            "(it names nothing until repointed or dropped)")


def missing(holder, to):
    """The receipt's warning on a relationship an edit wrote to an entity
    number that no entity holds, as a ``look_at`` target written that way
    is warned of."""
    return (f"Entity '{holder}' has an ext-cast relationship to entity {to}, which is not in the world "
            "(it names nothing until repointed or dropped)")


#: An entity the batch makes (it takes the next id, 10), an edit that
#: relates the lamp to it by name, the delete that takes it again, and an
#: edit of the lamp that carries no block.
MAKE = {"SpawnEntity": {"entity": {"name": "k"}}}
RELATE = {"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {
    "relationships": [{"to": "k", "kind": "leans on"}]}}}}
UNMAKE = {"DeleteEntity": {"id": "k"}}
NUDGE = {"ModifyEntity": {"id": "lamp", "patch": {"transform": {"position": [1, 0, 0]}}}}


def post(parts):
    return {"ModifyWorld": {"patch": {"creations": [
        {"id": 1, "name": "post", "bbox_half": [0.1, 0.5, 0.1], "entities": [], "parts": parts}]}}}


TO = "expected an entity id (an integer of 0 or more) or a name"
PROMINENCE = "expected lead, supporting or background"

#: What the schema's Cast and Relationship definitions admit and refuse,
#: and the pointer of the refusal (relative to the patch).
BLOCKS = [
    ("the page's example", {"role": "lone old fisherman", "prominence": "supporting",
                            "traits": ["few words", "stubborn"],
                            "relationships": [{"to": 2, "kind": "owes money to"},
                                              {"to": 1, "kind": "brother", "note": "years"}]}, None),
    ("an empty block", {}, None),
    ("lead", {"prominence": "lead"}, None),
    ("background", {"prominence": "background"}, None),
    ("empty lists", {"traits": [], "relationships": []}, None),
    ("a to by name", {"relationships": [{"to": "crate", "kind": "looks after"}]}, None),
    ("a to of id 0", {"relationships": [{"to": 0, "kind": "rival"}]}, None),
    ("a to of 2.0, an integer to the schema", {"relationships": [{"to": 2.0, "kind": "rival"}]}, None),
    ("an empty kind", {"relationships": [{"to": 2, "kind": ""}]}, None),
    ("an empty role", {"role": ""}, None),
    ("a trait twice", {"traits": ["stubborn", "stubborn"]}, None),
    ("an empty trait", {"traits": [""]}, None),
    ("two relationships to one entity", {"relationships": [{"to": 2, "kind": "sister"}, {"to": 2, "kind": "rival"}]}, None),
    ("schedule", {"role": "fisherman", "schedule": []}, "/ext-cast/schedule: unknown ext-cast field"),
    ("a misspelt key", {"rol": "fisherman"}, "/ext-cast/rol: unknown ext-cast field"),
    ("two unknown keys: the first in code-point order", {"zeta": 1, "role": "x", "alpha": 2},
     "/ext-cast/alpha: unknown ext-cast field"),
    ("a misspelt relationship key", {"relationships": [{"to": 2, "kind": "sister", "notes": "x"}]}, "/ext-cast/relationships/0/notes: unknown ext-cast field"),
    ("no to", {"relationships": [{"kind": "sister"}]}, "/ext-cast/relationships/0/to: to is required"),
    ("no kind", {"relationships": [{"to": 2}]}, "/ext-cast/relationships/0/kind: kind is required"),
    ("a null to", {"relationships": [{"to": None, "kind": "sister"}]}, "/ext-cast/relationships/0/to: to is required"),
    ("a null kind", {"relationships": [{"to": 2, "kind": None}]}, "/ext-cast/relationships/0/kind: kind is required"),
    ("a role of the wrong type", {"role": 5}, "/ext-cast/role: expected a string"),
    ("a null role", {"role": None}, "/ext-cast/role: expected a string"),
    ("a null note", {"relationships": [{"to": 2, "kind": "sister", "note": None}]}, "/ext-cast/relationships/0/note: expected a string"),
    ("a null prominence", {"prominence": None}, f"/ext-cast/prominence: {PROMINENCE}"),
    ("a null traits", {"traits": None}, "/ext-cast/traits: expected a list of strings"),
    ("a null relationships", {"relationships": None}, "/ext-cast/relationships: expected a list of relationships"),
    ("an unlisted prominence", {"prominence": "star"}, f"/ext-cast/prominence: {PROMINENCE}"),
    ("a prominence of the wrong type", {"prominence": 1}, f"/ext-cast/prominence: {PROMINENCE}"),
    ("a prominence that is a list", {"prominence": ["lead"]}, f"/ext-cast/prominence: {PROMINENCE}"),
    ("traits not a list", {"traits": "stubborn"}, "/ext-cast/traits: expected a list of strings"),
    ("a trait not a string", {"traits": ["stubborn", 3]}, "/ext-cast/traits/1: expected a string"),
    ("a null trait", {"traits": [None]}, "/ext-cast/traits/0: expected a string"),
    ("relationships not a list", {"relationships": {"to": 2, "kind": "sister"}}, "/ext-cast/relationships: expected a list of relationships"),
    ("a relationship not an object", {"relationships": ["sister"]}, "/ext-cast/relationships/0: expected an object"),
    ("a null relationship", {"relationships": [None]}, "/ext-cast/relationships/0: expected an object"),
    ("a fraction", {"relationships": [{"to": 1.5, "kind": "sister"}]}, f"/ext-cast/relationships/0/to: {TO}"),
    ("below 0", {"relationships": [{"to": -1, "kind": "sister"}]}, f"/ext-cast/relationships/0/to: {TO}"),
    ("an empty name", {"relationships": [{"to": "", "kind": "sister"}]}, f"/ext-cast/relationships/0/to: {TO}"),
    ("a boolean", {"relationships": [{"to": True, "kind": "sister"}]}, f"/ext-cast/relationships/0/to: {TO}"),
    ("a kind of the wrong type", {"relationships": [{"to": 2, "kind": 3}]}, "/ext-cast/relationships/0/kind: expected a string"),
    ("a note of the wrong type", {"relationships": [{"to": 2, "kind": "sister", "note": 7}]}, "/ext-cast/relationships/0/note: expected a string"),
    ("a string block", "fisherman", "/ext-cast: expected an object"),
    ("a list block", [], "/ext-cast: expected an object"),
    ("a number block", 5, "/ext-cast: expected an object"),
]


class CastAuthorityTests(unittest.TestCase):
    def refused(self, world, batch, error, op=0):
        r = ingest(world, batch)
        self.assertFalse(r["ok"], f"committed: {batch}")
        self.assertEqual(r["errors"], [f"op {op}: invalid: {error}"])

    def test_the_block_is_admitted_and_refused_as_the_schema_pins_it(self):
        for name, block, error in BLOCKS:
            with self.subTest(name):
                if error is None:
                    r = ingest(yard(), modify_lamp(copy.deepcopy(block)))
                    self.assertTrue(r["ok"], r.get("errors"))
                else:
                    self.refused(yard(), modify_lamp(copy.deepcopy(block)), error)

    def test_the_checks_reach_a_spawn_a_part_and_every_override_patch(self):
        bad = {"rol": "x"}

        def override(block):
            return {"creation": 1, "overrides": [{"part": "pole", "patch": {"ext-cast": block}}]}

        runs = [
            ([{"SpawnEntity": {"entity": {"name": "k", "ext-cast": bad}}}], "/ext-cast/rol"),
            ([post([{"id": 1, "name": "pole", "ext-cast": bad}])], "/creations/0/parts/0/ext-cast/rol"),
            ([{"SpawnEntity": {"entity": {"name": "k", "instance_of": override(bad)}}}],
             "/instance_of/overrides/0/patch/ext-cast/rol"),
            ([{"ModifyEntity": {"id": "lamp", "patch": {"instance_of": override(bad)}}}],
             "/instance_of/overrides/0/patch/ext-cast/rol"),
            ([post([{"id": 1, "name": "first", "instance_of": override(bad)}])],
             "/creations/0/parts/0/instance_of/overrides/0/patch/ext-cast/rol"),
        ]
        for batch, pointer in runs:
            self.refused(yard(), copy.deepcopy(batch), f"{pointer}: unknown ext-cast field")

    def test_any_to_inside_a_part_or_an_override_patch_is_refused(self):
        local = "no to inside a creation's part or an override patch"

        def part(rel):
            return [post([{"id": 1, "name": "pole", "ext-cast": {
                "role": "pole", "prominence": "background", "traits": ["old"], "relationships": rel}}])]

        self.assertTrue(ingest(yard(), part([]))["ok"])
        for to in (2, "crate", 0, -1):
            self.refused(yard(), part([{"to": to, "kind": "x"}]),
                         f"/creations/0/parts/0/ext-cast/relationships/0/to: {local}")

        def spawn(patch):
            return [{"SpawnEntity": {"entity": {"name": "k", "instance_of": {
                "creation": 1, "overrides": [{"part": "pole", "patch": patch}]}}}}]

        self.assertTrue(ingest(yard(), part([]) + spawn({"ext-cast": {"role": "gate pole"}}))["ok"])
        self.assertTrue(ingest(yard(), part([]) + spawn({"ext-cast": None}))["ok"])
        self.refused(yard(), part([]) + spawn({"ext-cast": {"relationships": [{"to": 2, "kind": "x"}]}}),
                     f"/instance_of/overrides/0/patch/ext-cast/relationships/0/to: {local}", op=1)

    def test_a_relationship_to_the_entity_itself_is_refused_however_the_to_names_it(self):
        error = "/ext-cast/relationships/0/to: a relationship to the entity itself"
        rel = lambda to: {"relationships": [{"to": to, "kind": "x"}]}  # noqa: E731
        self.refused(yard(), modify_lamp(rel(4)), error)
        self.refused(yard(), modify_lamp(rel(4.0)), error)
        self.refused(yard(), modify_lamp(rel("lamp")), error)
        self.refused(yard(), [{"ModifyEntity": {"id": "lamp", "patch": {
            "name": "lantern", "ext-cast": rel("lantern")}}}], error)
        self.refused(yard(), [{"ModifyEntity": {"id": "lamp", "patch": {"name": "lantern"}}},
                              {"ModifyEntity": {"id": 4, "patch": {"ext-cast": rel("lantern")}}}],
                     error, op=1)
        self.refused(yard(), [{"SpawnEntity": {"entity": {"name": "k", "ext-cast": rel("k")}}}], error)
        self.refused(yard(), [{"SpawnEntity": {"entity": {"id": 12, "name": "k", "ext-cast": rel(12)}}}], error)
        self.refused(yard(), [{"Batch": {"ops": [
            {"SpawnEntity": {"entity": {"name": "k"}}},
            {"ModifyEntity": {"id": "k", "patch": {"ext-cast": rel("k")}}}]}}], error)
        # A spawn without an explicit id gets the next one: a `to` by an
        # id the world holds names that entity.
        self.assertTrue(ingest(yard(), [{"SpawnEntity": {"entity": {"name": "k", "ext-cast": rel(4)}}}])["ok"])

    def test_a_to_a_delete_left_dangling_is_warned_of_on_that_batch_and_only_there(self):
        world = yard()
        deleted = ingest(world, [{"DeleteEntity": {"id": "crate"}}])
        self.assertTrue(deleted["ok"])
        self.assertEqual(cast_warnings(deleted["warnings"]), [
            "Entity 'keeper' has an ext-cast relationship to entity 2, which this batch deleted "
            "(it names nothing until repointed or dropped)",
            "Entity 'keeper' has an ext-cast relationship to entity 3, which this batch deleted "
            "(it names nothing until repointed or dropped)",
        ])
        self.assertEqual([r["to"] for r in deleted["state"]["by_id"][5]["ext-cast"]["relationships"]], [2, 3])
        later = ingest(deleted["state"], [{"ModifyEntity": {"id": "lamp", "patch": {
            "transform": {"position": [1, 0, 0]}}}}])
        self.assertTrue(later["ok"])
        self.assertEqual(cast_warnings(later["warnings"]), [])
        self.assertEqual(cast_warnings(ingest(world, [{"DeleteEntity": {"id": "keeper"}}])["warnings"]), [])
        self.assertEqual(cast_warnings(ingest(world, [{"DeleteEntity": {"id": "keeper"}},
                                                      {"DeleteEntity": {"id": "crate"}}])["warnings"]), [])
        # A to by an id no entity held before the batch is the edit's own
        # to warn of, in the edit's words — not the batch's delete's.
        self.assertEqual(cast_warnings(ingest(world, modify_lamp(
            {"relationships": [{"to": 99, "kind": "x"}]}))["warnings"]), [missing("lamp", 99)])
        inner = ingest(world, [{"Batch": {"ops": [{"DeleteEntity": {"id": "apple"}}]}}])
        self.assertEqual(cast_warnings(inner["warnings"]), [
            gone("keeper", 3),
        ])

    def test_a_relationship_written_to_an_entity_number_no_entity_holds_commits_with_one_warning(self):
        world = yard()
        written = {"relationships": [{"to": 99, "kind": "waits for"}]}
        # Before, this committed as written and nothing was said. Now the
        # receipt carries exactly one warning, the only one, naming the
        # holder and the number — the words the core gives a look_at
        # target written that way — and the relationship commits as written.
        first = ingest(world, modify_lamp(copy.deepcopy(written)))
        self.assertTrue(first["ok"], first.get("errors"))
        self.assertEqual(first["warnings"], [missing("lamp", 99)])
        self.assertEqual(first["state"]["by_id"][4]["ext-cast"], written)
        # The control: written to an entity the world holds, by id or by
        # name, nothing is said.
        for to in (2, "crate"):
            done = ingest(world, modify_lamp({"relationships": [{"to": to, "kind": "waits for"}]}))
            self.assertEqual(done["warnings"], [], to)
        # Once: the edit that wrote it belongs to an earlier batch, so a
        # later batch does not repeat it, though the relationship still
        # dangles.
        self.assertEqual(ingest(first["state"], [NUDGE])["warnings"], [])
        # One warning for the edit: a relationship beside it that resolves
        # adds none, here on a spawn, which the warning names by its name.
        spawn = ingest(world, [{"SpawnEntity": {"entity": {"name": "k", "ext-cast": {"relationships": [
            {"to": 99, "kind": "x"}, {"to": "lamp", "kind": "x"}]}}}}])
        self.assertEqual(spawn["warnings"], [missing("k", 99)])
        # Each relationship written to a number no entity holds is warned
        # of once, as each one a delete leaves dangling is.
        self.assertEqual(ingest(world, modify_lamp({"relationships": [
            {"to": 98, "kind": "x"}, {"to": 99, "kind": "x"}]}))["warnings"], [missing("lamp", 98), missing("lamp", 99)])
        # Inside a Batch, at every depth, the same, once.
        nested = ingest(world, [{"Batch": {"ops": [{"Batch": {"ops": modify_lamp(copy.deepcopy(written))}}]}}])
        self.assertEqual(nested["warnings"], [missing("lamp", 99)])
        # What the batch leaves is what is warned of: a later op of the
        # batch that gives the number an entity resolves the relationship,
        # and nothing is said — as with a look_at.
        later = ingest(world, modify_lamp({"relationships": [{"to": 10, "kind": "x"}]})
                       + [{"SpawnEntity": {"entity": {"id": 10, "name": "post"}}}])
        self.assertTrue(later["ok"], later.get("errors"))
        self.assertEqual(later["warnings"], [])
        # A later edit of the batch that rewrites or clears the block
        # decides: nothing is left to warn of, and the same relationship
        # sent twice is warned of once.
        self.assertEqual(ingest(world, modify_lamp(copy.deepcopy(written)) + modify_lamp({"role": "lamp"}))["warnings"], [])
        self.assertEqual(ingest(world, modify_lamp(copy.deepcopy(written)) + modify_lamp(None))["warnings"], [])
        self.assertEqual(ingest(world, modify_lamp(copy.deepcopy(written)) + modify_lamp(copy.deepcopy(written)))["warnings"],
                         [missing("lamp", 99)])

    def test_a_batch_that_makes_relates_and_deletes_warns_once_of_the_relationship_left_over(self):
        world = yard()
        # Before, the world before the batch never held the entity, so
        # nothing was said. Now the batch's delete left the relationship
        # dangling, and the receipt's one warning says so, in the delete's
        # words.
        done = ingest(world, [copy.deepcopy(op) for op in (MAKE, RELATE, UNMAKE)])
        self.assertTrue(done["ok"], done.get("errors"))
        self.assertEqual(done["warnings"], [gone("lamp", 10)])
        self.assertEqual(done["state"]["by_id"][4]["ext-cast"]["relationships"], [{"to": 10, "kind": "leans on"}])
        self.assertNotIn(10, done["state"]["by_id"])
        # The controls: nothing is left over while the entity stands, and
        # an entity made and deleted with no relationship naming it warns
        # of nothing.
        self.assertEqual(ingest(world, [copy.deepcopy(MAKE), copy.deepcopy(RELATE)])["warnings"], [])
        self.assertEqual(ingest(world, [copy.deepcopy(MAKE), copy.deepcopy(UNMAKE)])["warnings"], [])
        # On that batch only: a later batch does not repeat it.
        self.assertEqual(ingest(done["state"], [NUDGE])["warnings"], [])
        # A holder that went too warns of nothing.
        self.assertEqual(ingest(world, [copy.deepcopy(op) for op in (MAKE, RELATE, UNMAKE)]
                                + [{"DeleteEntity": {"id": "lamp"}}])["warnings"], [])
        # Inside a Batch, at every depth, the same, once.
        for ops in ([MAKE, RELATE, UNMAKE], [{"Batch": {"ops": [MAKE, RELATE, UNMAKE]}}]):
            self.assertEqual(ingest(world, [{"Batch": {"ops": copy.deepcopy(ops)}}])["warnings"], [gone("lamp", 10)])
        # By an explicit id, as by the name.
        self.assertEqual(ingest(world, [{"SpawnEntity": {"entity": {"id": 12, "name": "k"}}},
                                        modify_lamp({"relationships": [{"to": 12, "kind": "x"}]})[0],
                                        {"DeleteEntity": {"id": 12}}])["warnings"], [gone("lamp", 12)])
        # One warning where both could apply. A relationship written to
        # the number after the batch deleted it is the edit's, in the
        # edit's words.
        self.assertEqual(ingest(world, [copy.deepcopy(MAKE), copy.deepcopy(UNMAKE)]
                                + modify_lamp({"relationships": [{"to": 10, "kind": "x"}]}))["warnings"],
                         [missing("lamp", 10)])
        # One written to a number no entity held, which the batch then
        # gives an entity and deletes, is still said once, in the edit's
        # words.
        self.assertEqual(ingest(world, modify_lamp({"relationships": [{"to": 10, "kind": "x"}]})
                                + [{"SpawnEntity": {"entity": {"id": 10, "name": "k"}}}, {"DeleteEntity": {"id": 10}}])["warnings"],
                         [missing("lamp", 10)])

    def test_a_fault_among_the_edits_that_would_warn_refuses_at_the_fault_as_before(self):
        world = yard()
        fault = modify_lamp({"prominence": "star"})[0]
        at = f"op 4: invalid: /ext-cast/prominence: {PROMINENCE}"
        written = modify_lamp({"relationships": [{"to": 99, "kind": "x"}]})[0]
        after = ingest(world, [written, copy.deepcopy(MAKE), copy.deepcopy(RELATE), copy.deepcopy(UNMAKE), fault])
        self.assertEqual(after, {"ok": False, "errors": [at]})
        # Before them, the fault is still the one named, at its op.
        self.assertEqual(ingest(world, [fault, copy.deepcopy(MAKE), copy.deepcopy(RELATE), copy.deepcopy(UNMAKE)])["errors"],
                         [f"op 0: invalid: /ext-cast/prominence: {PROMINENCE}"])
        # Inside the Batch, after the inner ops that would warn.
        self.assertEqual(ingest(world, [NUDGE, {"Batch": {"ops": [MAKE, RELATE, UNMAKE, fault]}}])["errors"],
                         [f"op 1: invalid: /ext-cast/prominence: {PROMINENCE}"])
        # Nothing changed, and there is no receipt to warn on.
        self.assertNotIn("ext-cast", world["by_id"][4])
        self.assertNotIn("transform", world["by_id"][4])
        self.assertNotIn("k", world["name_to_id"])

    def test_a_held_block_the_authority_would_refuse_loads_and_an_edit_without_it_leaves_it(self):
        held = {"rol": "keeper", "relationships": [{"to": 6, "kind": "is"}, "x"]}
        world = yard([{"id": 6, "name": "odd", "ext-cast": held}])
        r = ingest(world, [{"ModifyEntity": {"id": "odd", "patch": {"transform": {"position": [1, 0, 0]}}}}])
        self.assertTrue(r["ok"], r.get("errors"))
        self.assertEqual(r["state"]["by_id"][6]["ext-cast"], held)
        self.assertTrue(ingest(world, [{"ModifyEntity": {"id": "odd", "patch": {"ext-cast": None}}}])["ok"])
        self.assertTrue(ingest(world, [{"DeleteEntity": {"id": "crate"}}])["ok"])

    def test_a_refusal_inside_a_batch_refuses_the_whole_batch_and_leaves_nothing(self):
        world = yard()
        self.refused(world, [
            {"ModifyEntity": {"id": "crate", "patch": {"name": "hamper"}}},
            {"Batch": {"ops": [{"SpawnEntity": {"entity": {"name": "k"}}}] + modify_lamp({"prominence": "star"})}},
        ], f"/ext-cast/prominence: {PROMINENCE}", op=1)
        self.assertEqual(world["by_id"][2]["name"], "crate")
        self.assertNotIn("k", world["name_to_id"])


if __name__ == "__main__":
    unittest.main()
