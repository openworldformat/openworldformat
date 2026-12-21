// The ext-cast implementing authority (spec/extensions/cast.md, "Intake")
// through this reference's `ingest`: the block read as the extension
// schema pins it, a relationship to the entity itself however its `to`
// names it, any `to` inside a creation's part or an override patch, and
// the warning on a `to` a batch's delete left dangling, given on that
// batch alone. The suite's cases are in conformance/authoring/cases.json,
// run by AuthoringOutcomesTests; these are the edges around them.

package org.openworldformat

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.fail
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

class CastAuthorityTests {
    private fun json(text: String): JsonElement = Json.parseToJsonElement(text)

    /** A ground, a crate with an apple on it, a lamp, and a keeper whose
     *  block names the crate and the apple; [extra] adds entities. */
    private fun yard(extra: String = ""): FoldState {
        val more = if (extra.isEmpty()) "" else ", $extra"
        return foldLog(parseManifest("""
            {"version": 3, "meta": {"name": "cast-edges"}, "next_entity_id": 10, "entities": [
              {"id": 1, "name": "ground", "shape": {"Plane": {"x": 20, "z": 20}}},
              {"id": 2, "name": "crate", "shape": {"Cuboid": {"x": 1, "y": 1, "z": 1}}},
              {"id": 3, "name": "apple", "parent": 2, "shape": {"Sphere": {"radius": 0.1}}},
              {"id": 4, "name": "lamp", "shape": {"Cylinder": {"radius": 0.1, "height": 1}}},
              {"id": 5, "name": "keeper", "ext-cast": {"role": "yard keeper", "relationships": [
                {"to": 2, "kind": "looks after"}, {"to": 3, "kind": "guards"}]}}$more]}
        """), emptyList())
    }

    private fun modifyLamp(block: String) = """[{"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": $block}}}]"""

    private fun post(parts: String) =
        """{"ModifyWorld": {"patch": {"creations": [{"id": 1, "name": "post", "bbox_half": [0.1, 0.5, 0.1], "entities": [], "parts": $parts}]}}}"""

    private fun errors(state: FoldState, batch: String): List<String> =
        when (val r = ingest(state, json(batch))) {
            is IngestResult.Refused -> r.errors
            is IngestResult.Ingested -> fail("committed: $batch")
        }

    private fun done(state: FoldState, batch: String): IngestResult.Ingested =
        when (val r = ingest(state, json(batch))) {
            is IngestResult.Ingested -> r
            is IngestResult.Refused -> fail("refused $batch: ${r.errors}")
        }

    private fun castWarnings(done: IngestResult.Ingested) = done.warnings.filter { "ext-cast relationship" in it }

    @Test
    fun theBlockIsAdmittedAndRefusedAsTheSchemaPinsIt() {
        val world = yard()
        val to = "expected an entity id (an integer of 0 or more) or a name"
        listOf(
            "{}", """{"role": "", "prominence": "lead", "traits": ["a", "a", ""]}""",
            """{"prominence": "background", "traits": [], "relationships": []}""",
            """{"relationships": [{"to": 0, "kind": ""}, {"to": 2, "kind": "x", "note": ""}]}""",
            """{"relationships": [{"to": "crate", "kind": "x"}, {"to": 2.0, "kind": "y"}]}""",
            """{"relationships": [{"to": 2, "kind": "sister"}, {"to": 2, "kind": "rival"}]}""",
            "null",
        ).forEach { done(world, modifyLamp(it)) }
        listOf(
            "5" to "/ext-cast: expected an object",
            "\"fisherman\"" to "/ext-cast: expected an object",
            "[]" to "/ext-cast: expected an object",
            """{"schedule": []}""" to "/ext-cast/schedule: unknown ext-cast field",
            """{"rol": "x"}""" to "/ext-cast/rol: unknown ext-cast field",
            """{"role": null}""" to "/ext-cast/role: expected a string",
            """{"role": 5}""" to "/ext-cast/role: expected a string",
            """{"prominence": "star"}""" to "/ext-cast/prominence: expected lead, supporting or background",
            """{"prominence": 1}""" to "/ext-cast/prominence: expected lead, supporting or background",
            """{"traits": "a"}""" to "/ext-cast/traits: expected a list of strings",
            """{"traits": ["a", 3]}""" to "/ext-cast/traits/1: expected a string",
            """{"relationships": {}}""" to "/ext-cast/relationships: expected a list of relationships",
            """{"relationships": ["x"]}""" to "/ext-cast/relationships/0: expected an object",
            """{"relationships": [{"to": 2, "kind": "x", "notes": ""}]}""" to "/ext-cast/relationships/0/notes: unknown ext-cast field",
            """{"relationships": [{"kind": "x"}]}""" to "/ext-cast/relationships/0/to: to is required",
            """{"relationships": [{"to": null, "kind": "x"}]}""" to "/ext-cast/relationships/0/to: to is required",
            """{"relationships": [{"to": 1.5, "kind": "x"}]}""" to "/ext-cast/relationships/0/to: $to",
            """{"relationships": [{"to": -1, "kind": "x"}]}""" to "/ext-cast/relationships/0/to: $to",
            """{"relationships": [{"to": "", "kind": "x"}]}""" to "/ext-cast/relationships/0/to: $to",
            """{"relationships": [{"to": true, "kind": "x"}]}""" to "/ext-cast/relationships/0/to: $to",
            """{"relationships": [{"to": 2}]}""" to "/ext-cast/relationships/0/kind: kind is required",
            """{"relationships": [{"to": 2, "kind": null}]}""" to "/ext-cast/relationships/0/kind: kind is required",
            """{"relationships": [{"to": 2, "kind": 3}]}""" to "/ext-cast/relationships/0/kind: expected a string",
            """{"relationships": [{"to": 2, "kind": "x", "note": null}]}""" to "/ext-cast/relationships/0/note: expected a string",
        ).forEach { (block, error) -> assertEquals(listOf("op 0: $error"), errors(world, modifyLamp(block)), block) }
    }

    @Test
    fun theChecksReachASpawnAPartAndEveryOverridePatch() {
        val world = yard()
        val bad = """{"rol": "x"}"""
        val override = """{"creation": 1, "overrides": [{"part": "pole", "patch": {"ext-cast": $bad}}]}"""
        listOf(
            """[{"SpawnEntity": {"entity": {"name": "k", "ext-cast": $bad}}}]""" to "/ext-cast/rol",
            "[${post("""[{"id": 1, "name": "pole", "ext-cast": $bad}]""")}]" to "/creations/0/parts/0/ext-cast/rol",
            """[{"SpawnEntity": {"entity": {"name": "k", "instance_of": $override}}}]""" to "/instance_of/overrides/0/patch/ext-cast/rol",
            """[{"ModifyEntity": {"id": "lamp", "patch": {"instance_of": $override}}}]""" to "/instance_of/overrides/0/patch/ext-cast/rol",
            "[${post("""[{"id": 1, "name": "first", "instance_of": $override}]""")}]" to "/creations/0/parts/0/instance_of/overrides/0/patch/ext-cast/rol",
        ).forEach { (batch, pointer) ->
            assertEquals(listOf("op 0: $pointer: unknown ext-cast field"), errors(world, batch), batch)
        }
    }

    @Test
    fun anyToInsideAPartOrAnOverridePatchIsRefused() {
        val world = yard()
        val local = "no to inside a creation's part or an override patch"
        fun part(relationships: String) = post(
            """[{"id": 1, "name": "pole", "ext-cast": {"role": "pole", "prominence": "background", "traits": ["old"], "relationships": $relationships}}]""")
        done(world, "[${part("[]")}]")
        for (to in listOf("2", "\"crate\"", "0", "-1")) {
            assertEquals(listOf("op 0: /creations/0/parts/0/ext-cast/relationships/0/to: $local"),
                errors(world, "[${part("""[{"to": $to, "kind": "x"}]""")}]"))
        }
        fun spawn(patch: String) =
            """{"SpawnEntity": {"entity": {"name": "k", "instance_of": {"creation": 1, "overrides": [{"part": "pole", "patch": $patch}]}}}}"""
        done(world, "[${part("[]")}, ${spawn("""{"ext-cast": {"role": "gate pole"}}""")}]")
        done(world, "[${part("[]")}, ${spawn("""{"ext-cast": null}""")}]")
        assertEquals(listOf("op 1: /instance_of/overrides/0/patch/ext-cast/relationships/0/to: $local"),
            errors(world, "[${part("[]")}, ${spawn("""{"ext-cast": {"relationships": [{"to": 2, "kind": "x"}]}}""")}]"))
    }

    @Test
    fun aRelationshipToTheEntityItselfIsRefusedHoweverTheToNamesIt() {
        val world = yard()
        val error = "/ext-cast/relationships/0/to: a relationship to the entity itself"
        fun rel(to: String) = """{"relationships": [{"to": $to, "kind": "x"}]}"""
        listOf(
            modifyLamp(rel("4")) to 0,
            modifyLamp(rel("4.0")) to 0,
            modifyLamp(rel("\"lamp\"")) to 0,
            """[{"ModifyEntity": {"id": "lamp", "patch": {"name": "lantern", "ext-cast": ${rel("\"lantern\"")}}}}]""" to 0,
            """[{"ModifyEntity": {"id": "lamp", "patch": {"name": "lantern"}}}, {"ModifyEntity": {"id": 4, "patch": {"ext-cast": ${rel("\"lantern\"")}}}}]""" to 1,
            """[{"SpawnEntity": {"entity": {"name": "k", "ext-cast": ${rel("\"k\"")}}}}]""" to 0,
            """[{"SpawnEntity": {"entity": {"id": 12, "name": "k", "ext-cast": ${rel("12")}}}}]""" to 0,
            """[{"Batch": {"ops": [{"SpawnEntity": {"entity": {"name": "k"}}}, {"ModifyEntity": {"id": "k", "patch": {"ext-cast": ${rel("\"k\"")}}}}]}}]""" to 0,
        ).forEach { (batch, op) -> assertEquals(listOf("op $op: $error"), errors(world, batch), batch) }
        done(world, """[{"SpawnEntity": {"entity": {"name": "k", "ext-cast": ${rel("4")}}}}]""")
    }

    @Test
    fun aToADeleteLeftDanglingIsWarnedOfOnThatBatchAndOnlyThere() {
        val world = yard()
        fun gone(id: Int) =
            "Entity 'keeper' has an ext-cast relationship to entity $id, which this batch deleted (it names nothing until repointed or dropped)"
        val deleted = done(world, """[{"DeleteEntity": {"id": "crate"}}]""")
        assertEquals(listOf(gone(2), gone(3)), castWarnings(deleted))
        val keeper = deleted.state.entities.first { it.id == 5 }
        assertEquals(JsonPrimitive(2), keeper.fields["ext-cast"]?.obj?.get("relationships")?.arr?.get(0)?.obj?.get("to"))
        val later = done(deleted.state, """[{"ModifyEntity": {"id": "lamp", "patch": {"transform": {"position": [1, 0, 0]}}}}]""")
        assertEquals(emptyList(), castWarnings(later))
        assertEquals(emptyList(), castWarnings(done(world, """[{"DeleteEntity": {"id": "keeper"}}]""")))
        assertEquals(emptyList(), castWarnings(done(world, """[{"DeleteEntity": {"id": "keeper"}}, {"DeleteEntity": {"id": "crate"}}]""")))
        assertEquals(emptyList(), castWarnings(done(world, modifyLamp("""{"relationships": [{"to": 99, "kind": "x"}]}"""))))
        assertEquals(listOf(gone(3)), castWarnings(done(world, """[{"Batch": {"ops": [{"DeleteEntity": {"id": "apple"}}]}}]""")))
    }

    @Test
    fun aHeldBlockTheAuthorityWouldRefuseLoadsAndAnEditWithoutItLeavesIt() {
        val held = """{"rol": "keeper", "relationships": [{"to": 6, "kind": "is"}, "x"]}"""
        val world = yard("""{"id": 6, "name": "odd", "ext-cast": $held}""")
        val moved = done(world, """[{"ModifyEntity": {"id": "odd", "patch": {"transform": {"position": [1, 0, 0]}}}}]""")
        assertEquals(json(held), moved.state.entities.first { it.id == 6 }.fields["ext-cast"])
        done(world, """[{"ModifyEntity": {"id": "odd", "patch": {"ext-cast": null}}}]""")
        done(world, """[{"DeleteEntity": {"id": "crate"}}]""")
    }

    @Test
    fun aRefusalInsideABatchRefusesTheWholeBatch() {
        val world = yard()
        assertEquals(
            listOf("op 1: /ext-cast/prominence: expected lead, supporting or background"),
            errors(world, """[{"ModifyEntity": {"id": "crate", "patch": {"name": "hamper"}}}, {"Batch": {"ops": [{"SpawnEntity": {"entity": {"name": "k"}}}, {"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {"prominence": "star"}}}}]}}]"""))
        assertEquals("crate", world.entities.first { it.id == 2 }.name)
    }
}
