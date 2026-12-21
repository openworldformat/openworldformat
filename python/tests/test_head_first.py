"""The live-authoring rules this reference reads (spec/session.md "The fold
is total", spec/package.md "Head-first") — mirrors js/test/authoring.test.mjs
and the Rust conformance suite: every world survives an empty fold, every
example's manifest is the fold to main, and ModifyWorld reaches every scene
field and undoes. Python compares 2 and 2.0 as equal, as JSON does."""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from openworldformat import (
    BASE_SNAPSHOT,
    SUPPORTED_FORMAT_VERSION,
    WorldFormatError,
    compute_entry_id,
    compute_inverse,
    fold_log,
    fold_path,
    ingest,
    manifest_text,
    merge_patch,
    parse_log_line,
    parse_manifest,
    read_package,
    to_manifest,
)

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = sorted(d for d in (ROOT / "examples").iterdir() if (d / "manifest.json").exists())


def normalized(m: dict) -> dict:
    """A world compared as a world: entities by id, empty and null fields
    as absent, next_entity_id by its effective value."""
    out = {k: v for k, v in m.items() if v is not None and v != []}
    past = max((e["id"] + 1 for e in m.get("entities", [])), default=1)
    out["next_entity_id"] = max(m.get("next_entity_id") or 1, past)
    out["entities"] = sorted(m.get("entities", []), key=lambda e: e["id"])
    return out


class HeadFirstTest(unittest.TestCase):
    def test_the_fold_is_total_every_world_survives_an_empty_fold(self):
        worlds = [(p.name, p) for p in sorted((ROOT / "conformance").glob("*.json"))]
        for d in EXAMPLES:
            worlds.append((f"{d.name}/base", d / BASE_SNAPSHOT))
            worlds.append((f"{d.name}/head", d / "manifest.json"))
        for name, path in worlds:
            manifest = parse_manifest(path.read_text())
            state = fold_log(manifest, [])
            # Names bind at ingestion: compare against the bound entities.
            bound = {**manifest, "entities": state["entities"]}
            self.assertEqual(normalized(to_manifest(state)), normalized(bound), name)

    def test_meta_a_creation_and_an_entity_keep_their_extension_keys(self):
        manifest = parse_manifest(
            (ROOT / "conformance" / "extension-keys.json").read_text(), strict=True)
        folded = to_manifest(fold_log(manifest, []))
        self.assertEqual(folded["meta"]["ext-game"], manifest["meta"]["ext-game"])
        self.assertEqual(folded["meta"]["ext-about"], manifest["meta"]["ext-about"])
        self.assertEqual(folded["creations"][0]["ext-about"],
                         manifest["creations"][0]["ext-about"])
        self.assertIsNotNone(manifest["creations"][0]["parts"][0].get("ext-about"))
        self.assertEqual(folded["creations"][0]["parts"][0]["ext-about"],
                         manifest["creations"][0]["parts"][0]["ext-about"])
        self.assertEqual(folded["entities"][2]["ext-about"],
                         manifest["entities"][2]["ext-about"])
        self.assertIsNotNone(manifest["creations"][0]["parts"][0].get("ext-cast"))
        self.assertEqual(folded["creations"][0]["parts"][0]["ext-cast"],
                         manifest["creations"][0]["parts"][0]["ext-cast"])
        self.assertEqual(len(manifest["entities"][2]["ext-cast"]["relationships"]), 1)
        self.assertEqual(folded["entities"][2]["ext-cast"],
                         manifest["entities"][2]["ext-cast"])

    def test_every_example_is_head_first_its_manifest_is_the_fold_to_main(self):
        self.assertEqual(SUPPORTED_FORMAT_VERSION, 2)
        for d in EXAMPLES:
            base, entries, head, package = read_package(d)
            self.assertEqual(package["format_version"], 2, d.name)
            tip = (package.get("refs") or {}).get("main")
            state = fold_path(base, entries, tip)
            self.assertEqual(normalized(to_manifest(state)), normalized(head), d.name)
            sha = hashlib.sha256((d / "manifest.json").read_bytes()).hexdigest()
            self.assertEqual(package["world_sha256"], sha, f"{d.name}: world_sha256")

    def test_read_package_decodes_utf8_with_a_legacy_default_locale(self):
        with tempfile.TemporaryDirectory() as tmp:
            world = Path(tmp) / "encoding.world"
            world.mkdir()

            def write_json(path, value):
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

            write_json(world / "snapshots" / "base.json", {
                "version": 3,
                "meta": {"name": "base", "description": "base — π"},
                "entities": [],
                "next_entity_id": 1,
            })
            write_json(world / "manifest.json", {
                "version": 3,
                "meta": {"name": "head", "description": "head — π"},
                "entities": [],
                "next_entity_id": 1,
            })
            write_json(world / "package.json", {
                "format_version": 2,
                "name": "package — π",
            })
            (world / "ops.jsonl").write_text(
                json.dumps({"revision": 1, "message": "log — π", "ops": []}, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )

            original_read_text = Path.read_text

            def legacy_read_text(path, encoding=None, errors=None):
                return original_read_text(path, encoding=encoding or "cp1252", errors=errors)

            with mock.patch.object(Path, "read_text", new=legacy_read_text):
                base, entries, head, package = read_package(world)

            for label, actual, expected in [
                ("base", base["meta"]["description"], "base — π"),
                ("log", entries[0]["message"], "log — π"),
                ("head", head["meta"]["description"], "head — π"),
                ("package", package["name"], "package — π"),
            ]:
                with self.subTest(label=label):
                    self.assertEqual(actual, expected)

    def test_modify_world_reaches_every_scene_field_and_undoes(self):
        manifest = parse_manifest((ROOT / "examples" / "hello-world" / "manifest.json").read_text())
        state = fold_log(manifest, [])
        op = {"ModifyWorld": {"patch": {
            "meta": {"name": "hello-again", "description": "renamed"},
            "environment": None,
            "tours": [{"name": "walk", "waypoints": []}],
            "soundtrack": None,
        }}}
        inverse = compute_inverse(op, state)
        line = lambda ops, rev: parse_log_line(json.dumps({"revision": rev, "ops": ops}))
        changed = fold_log(manifest, [line([op], 1)])
        m = to_manifest(changed)
        self.assertEqual(m["meta"]["name"], "hello-again")
        self.assertNotIn("environment", m, "null clears")
        self.assertEqual(len(m["tours"]), 1)
        back = fold_log(m, [line([inverse], 2)])
        self.assertEqual(normalized(to_manifest(back)), normalized(to_manifest(state)))
        with self.assertRaises(WorldFormatError):
            fold_log(m, [line([{"ModifyWorld": {"patch": {"meta": None}}}], 2)])


    def test_an_entrys_message_is_part_of_its_identity_in_every_reference(self):
        entry = parse_log_line('{"id":"x","parent":"e6","revision":7,"author":{"name":"claude"},"timestamp_ms":1790000000123,"message":"a lantern by the gate","ops":[{"DeleteEntity":{"id":21}}]}')
        self.assertEqual(entry["message"], "a lantern by the gate")
        self.assertEqual(compute_entry_id(entry), "sha256:a7cd0955d35a2ff15b16ad7cc3440fb064d675ceceeca865a7ace463a5d177f2")


def yard():
    """The world the ingest tests author against: a plane and a crate."""
    return fold_log(parse_manifest(json.dumps({
        "version": 3,
        "meta": {"name": "yard"},
        "entities": [
            {"id": 1, "name": "ground", "shape": {"Plane": {"x": 20, "z": 20}}},
            {"id": 2, "name": "crate", "transform": {"position": [0, 0.5, 0], "scale": [2, 2, 2]},
             "material": {"color": [0.6, 0.4, 0.2, 1], "roughness": 0.8}},
        ],
        "next_entity_id": 3,
    })), [])


class IngestTest(unittest.TestCase):
    def test_ingest_binds_names_allocates_ids_and_merges_partial_patches(self):
        done = ingest(yard(), [
            {"SpawnEntity": {"entity": {"name": "lamp", "parent": "crate"}}},
            {"ModifyEntity": {"id": "crate", "patch": {
                "transform": {"position": [3, 0.5, 0]},
                "material": {"base_color_texture": "brick.png"},
            }}},
            {"ModifyWorld": {"patch": {"meta": {"description": "a yard"}}}},
        ])
        self.assertTrue(done["ok"])
        self.assertEqual(done["spawned"]["lamp"], 3)
        crate = done["state"]["by_id"][2]
        self.assertEqual(crate["transform"]["scale"], [2, 2, 2], "scale kept")
        self.assertEqual(crate["material"]["roughness"], 0.8, "roughness kept")
        self.assertEqual(done["state"]["by_id"][3]["parent"], 2)
        self.assertEqual(to_manifest(done["state"])["meta"]["description"], "a yard")
        self.assertEqual(done["state"]["name"], "yard", "meta merges, the name stays")
        # What commits is the whole value: the fold needs no merging.
        self.assertEqual(done["ops"][1]["ModifyEntity"]["patch"]["transform"]["scale"], [2, 2, 2])

    def test_one_bad_op_refuses_the_batch_with_a_reason_per_op(self):
        state = yard()
        before = to_manifest(state)
        done = ingest(state, [
            {"ModifyEntity": {"id": "crate", "patch": {"material": {"colour": [1, 0, 0, 1]}}}},
            {"DeleteEntity": {"id": "nobody"}},
            {"MoveEntity": {"id": 2}},
            {"SpawnEntity": {"entity": {"id": 1, "name": "again"}}},
            {"ModifyEntity": {"id": "ground", "patch": {"transform": {"position": [0, 1, 0]}}}},
        ])
        self.assertFalse(done["ok"])
        self.assertEqual(len(done["errors"]), 4, done["errors"])
        self.assertRegex(done["errors"][0], r"^op 0: /ModifyEntity/patch/material/colour")
        self.assertIn('no entity is named "nobody"', done["errors"][1])
        self.assertIn("isn't an op kind", done["errors"][2])
        self.assertIn("already exists", done["errors"][3])
        self.assertEqual(to_manifest(state), before, "the state it was given is untouched")

    def test_merge_patch_is_rfc_7396(self):
        self.assertEqual(
            merge_patch({"a": 1, "b": {"c": 2, "d": 3}}, {"b": {"c": None, "e": 4}, "f": 5}),
            {"a": 1, "b": {"d": 3, "e": 4}, "f": 5},
        )

    def test_merge_patch_strips_nulls_where_the_current_value_has_no_such_member(self):
        # A member the current value lacks, or a current value that is not
        # a dict: the patch merges into an empty one.
        self.assertEqual(
            merge_patch({"a": 1}, {"b": {"c": 1, "d": None, "e": {"f": None, "g": [None, 2]}}}),
            {"a": 1, "b": {"c": 1, "e": {"g": [None, 2]}}},
        )
        self.assertEqual(merge_patch(None, {"a": {"b": None, "c": 1}, "d": None}), {"a": {"c": 1}})
        self.assertEqual(merge_patch(7, {"a": {"b": None}}), {"a": {}})
        self.assertEqual(merge_patch([1, 2], {"a": 1, "b": None}), {"a": 1})
        # Lists are replaced whole, never searched; a non-dict patch replaces.
        self.assertEqual(merge_patch({"a": [1]}, {"a": [{"b": None}]}), {"a": [{"b": None}]})
        self.assertIsNone(merge_patch({"a": 1}, None))
        self.assertEqual(
            merge_patch({"b": {"c": 0}}, {"b": {"c": 1, "d": None}}),
            merge_patch({}, {"b": {"c": 1, "d": None}}),
        )

    def test_ingest_merges_a_patch_where_the_world_holds_nothing_to_merge_into(self):
        done = ingest(yard(), [
            {"SetEnvironment": {"env": {"fog_density": 0.02, "ext-h3": {
                "cell": "8f1fb46741a12d5", "resolution": 15, "body": None}}}},
            {"ModifyEntity": {"id": "ground", "patch": {"material": {
                "color": [0, 1, 0, 1], "roughness": None}}}},
            {"ModifyWorld": {"patch": {"meta": {"ext-provenance": {
                "model": "terrain-gen", "biome": None}}}}},
        ])
        self.assertTrue(done["ok"], done.get("errors"))
        self.assertEqual(done["ops"][0], {"SetEnvironment": {"env": {
            "fog_density": 0.02, "ext-h3": {"cell": "8f1fb46741a12d5", "resolution": 15}}}})
        self.assertEqual(done["ops"][1], {"ModifyEntity": {"id": 1, "patch": {
            "material": {"color": [0, 1, 0, 1]}}}})
        self.assertEqual(done["ops"][2]["ModifyWorld"]["patch"]["meta"]["ext-provenance"],
                         {"model": "terrain-gen"})
        self.assertEqual(done["state"]["environment"]["ext-h3"],
                         {"cell": "8f1fb46741a12d5", "resolution": 15})
        # A null at the top of a merge-patch field still removes the field.
        cleared = ingest(done["state"], [
            {"ModifyEntity": {"id": "ground", "patch": {"material": None}}}])
        self.assertTrue(cleared["ok"], cleared.get("errors"))
        self.assertIsNone(cleared["ops"][0]["ModifyEntity"]["patch"]["material"])
        self.assertNotIn("material", cleared["state"]["by_id"][1])

    def test_a_refused_batchs_edits_are_not_in_the_trial_the_ops_after_it_see(self):
        # The refused Batch spawned "post": had that spawn stayed in the
        # trial, the later spawn of the same name would be refused too. Only
        # the trial is checked here. The name stays in the table of spawned
        # names, which binds nothing: the authoring case "a name a refused
        # Batch spawned does not bind in the batch's later ops" pins that.
        done = ingest(yard(), [
            {"Batch": {"ops": [{"SpawnEntity": {"entity": {"name": "post"}}},
                               {"DeleteEntity": {"id": "nobody"}}]}},
            {"SpawnEntity": {"entity": {"name": "post"}}},
        ])
        self.assertFalse(done["ok"])
        self.assertEqual(len(done["errors"]), 1, done["errors"])
        self.assertRegex(done["errors"][0], r'^op 0: .*no entity is named "nobody"')

    def test_a_name_a_batchs_earlier_op_deleted_no_longer_binds_in_it(self):
        done = ingest(yard(), [{"Batch": {"ops": [
            {"DeleteEntity": {"id": "crate"}},
            {"ModifyEntity": {"id": "crate", "patch": {"transform": {"position": [0, 1, 0]}}}},
        ]}}])
        self.assertFalse(done["ok"])
        self.assertRegex(done["errors"][0], r'^op 0: no entity is named "crate"')

    def test_a_batch_without_an_ops_array_is_refused(self):
        done = ingest(yard(), [{"Batch": {}}])
        self.assertEqual(done, {"ok": False, "errors": ['op 0: Batch needs an "ops" array']})

    def test_every_example_head_is_in_canonical_text(self):
        for d in EXAMPLES:
            text = (d / "manifest.json").read_text()
            self.assertEqual(manifest_text(parse_manifest(text)), text, d.name)
        # Members sorted, nulls left out, plain arrays inline, entities by id.
        self.assertEqual(
            manifest_text({"version": 3, "meta": {"name": "t", "description": None},
                           "entities": [{"name": "b", "id": 2},
                                        {"id": 1, "name": "a",
                                         "transform": {"position": [0.1, 2, -3.5]}}]}),
            '{\n  "entities": [\n    {\n      "id": 1,\n      "name": "a",\n      "transform": {\n'
            '        "position": [0.1, 2, -3.5]\n      }\n    },\n    {\n      "id": 2,\n'
            '      "name": "b"\n    }\n  ],\n  "meta": {\n    "name": "t"\n  },\n  "version": 3\n}\n',
        )


if __name__ == "__main__":
    unittest.main()
