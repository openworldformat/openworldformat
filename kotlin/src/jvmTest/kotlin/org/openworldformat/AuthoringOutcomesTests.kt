// The authoring outcome suite (conformance/authoring/cases.json) through
// this reference's `ingest`: each batch over the base world, and what
// must come back — mirrors rust/tests/authoring_outcomes.rs, the
// normative runner. `ops[].path` is a JSON pointer into the committed
// op, `world[].path` one into the named entity, `manifest[].path` one into
// the world as its manifest; `undo_last` checks the world after the
// inverse of the batch's last op; `warnings` is the receipt's warnings,
// exactly; numbers compare by value.

package org.openworldformat

import kotlin.math.abs
import kotlin.math.max
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** An array segment of a pointer: a non-negative integer, no sign, no leading zero. */
private val INDEX = Regex("0|[1-9][0-9]*")

/** A JSON pointer into a value (`/a/0/b`), or null where it leads nowhere;
 *  a JSON null at the path is [kotlinx.serialization.json.JsonNull], a value. */
private fun at(value: JsonElement, pointer: String): JsonElement? {
    var node: JsonElement = value
    for (raw in pointer.split("/").drop(1)) {
        val key = raw.replace("~1", "/").replace("~0", "~")
        node = when (node) {
            is JsonArray -> if (INDEX.matches(key)) node.getOrNull(key.toIntOrNull() ?: return null) ?: return null else return null
            is JsonObject -> node[key] ?: return null
            else -> return null
        }
    }
    return node
}

/** Numbers compare by value — the suite writes 2, a float field reads back 2.0. */
private fun same(a: JsonElement, b: JsonElement): Boolean {
    val x = a.dbl
    val y = b.dbl
    return when {
        x != null && y != null && a is JsonPrimitive && b is JsonPrimitive && !a.isString && !b.isString ->
            abs(x - y) <= 1e-6 * max(max(abs(x), abs(y)), 1.0)
        a is JsonArray && b is JsonArray -> a.size == b.size && a.zip(b).all { (p, q) -> same(p, q) }
        a is JsonObject && b is JsonObject -> a.size == b.size && a.all { (k, v) -> b[k]?.let { same(v, it) } == true }
        else -> a == b
    }
}

/** The `expect` members this runner implements: a case with any other fails. */
private val KNOWN = setOf(
    "result", "errors_contain", "warnings", "warnings_contain", "spawned", "ops", "world", "manifest", "undo_last")

class AuthoringOutcomesTests {
    /** The `expect` members this runner implements, and their shapes: a case
     *  with any other member, a member of the wrong shape, or a member its
     *  result never reads fails rather than passing unread. */
    private fun implemented(name: String, expect: JsonObject) {
        fun shape(ok: Boolean, what: String) = assertTrue(ok, "$name: $what")
        for (key in expect.keys) shape(key in KNOWN, "expect.$key is not a member this runner implements")
        val result = expect["result"]?.str
        shape(result == "committed" || result == "refused", "expect.result is neither committed nor refused")
        val unread = if (result == "committed") listOf("errors_contain")
        else listOf("ops", "spawned", "warnings", "warnings_contain", "undo_last")
        for (key in unread) shape(key !in expect, "expect.$key is never read on a $result case")
        fun pointer(p: JsonElement?): Boolean = p?.str?.let { it.isEmpty() || it.startsWith("/") } == true
        fun count(p: JsonElement?): Boolean = p is JsonPrimitive && !p.isString && (p.int ?: -1) >= 0
        fun world(p: JsonElement): Boolean {
            val o = p.obj ?: return false
            if (o["entity"]?.str == null) return false
            return if (o["absent"] == JsonPrimitive(true)) "path" !in o && "equals" !in o
            else "absent" !in o && pointer(o["path"]) && "equals" in o
        }
        fun manifest(p: JsonElement): Boolean {
            val o = p.obj ?: return false
            return pointer(o["path"]) && "equals" in o
        }
        fun op(p: JsonElement): Boolean = manifest(p) && count(p.obj?.get("op"))
        fun arrayOf(owner: JsonObject, key: String, where: String, predicate: (JsonElement) -> Boolean) {
            val value = owner[key] ?: return
            val list = value.arr ?: fail("$name: $where is not an array")
            list.forEachIndexed { i, p -> shape(predicate(p), "$where[$i] is not of its shape") }
        }
        arrayOf(expect, "errors_contain", "expect.errors_contain") { it.str != null }
        arrayOf(expect, "warnings", "expect.warnings") { it.str != null }
        arrayOf(expect, "warnings_contain", "expect.warnings_contain") { it.str != null }
        arrayOf(expect, "world", "expect.world", ::world)
        arrayOf(expect, "manifest", "expect.manifest", ::manifest)
        arrayOf(expect, "ops", "expect.ops", ::op)
        expect["spawned"]?.let { spawned ->
            shape(spawned.obj?.values?.all(::count) == true, "expect.spawned is not an object of ids")
        }
        expect["undo_last"]?.let { undoValue ->
            val undo = undoValue.obj ?: fail("$name: expect.undo_last is not an object")
            for (key in undo.keys) shape(key == "world" || key == "manifest", "expect.undo_last.$key is not a member this runner implements")
            arrayOf(undo, "world", "expect.undo_last.world", ::world)
            arrayOf(undo, "manifest", "expect.undo_last.manifest", ::manifest)
        }
    }

    private fun checkManifest(name: String, state: FoldState, predicates: List<JsonElement>, place: String) {
        val json = toManifest(state).toJson()
        for (p in predicates) {
            val predicate = p.obj!!
            val path = predicate["path"]!!.str!!
            val got = at(json, path) ?: fail("$name ($place): the manifest has nothing at $path")
            val want = predicate["equals"]!!
            assertTrue(same(got, want), "$name ($place): the manifest at $path is $got, expected $want")
        }
    }

    private val suite: JsonObject = json(readResource("conformance/authoring/cases.json")).obj!!

    private fun checkWorld(name: String, state: FoldState, predicates: List<JsonElement>) {
        for (p in predicates) {
            val predicate = p.obj!!
            val entityName = predicate["entity"]!!.str!!
            val entity = state.entities.firstOrNull { it.name == entityName }
            if (predicate["absent"]?.bool == true) {
                assertNull(entity, "$name: entity '$entityName' should be absent")
                continue
            }
            assertNotNull(entity, "$name: no entity '$entityName'")
            val path = predicate["path"]!!.str!!
            val json = entity.toJson()
            val got = at(json, path) ?: fail("$name: '$entityName' has nothing at $path: $json")
            val want = predicate["equals"]!!
            assertTrue(same(got, want), "$name: '$entityName' at $path is $got, expected $want")
        }
    }

    @Test
    fun authoringOutcomesHold() {
        val base = foldLog(parseManifest(suite["base"]!!.toString()), emptyList())
        val cases = suite["cases"]!!.arr!!
        assertTrue(cases.isNotEmpty())
        for (c in cases) {
            val case = c.obj!!
            val name = case["name"]!!.str!!
            val expect = case["expect"]!!.obj!!
            val world = expect["world"]?.arr ?: emptyList()
            val manifest = expect["manifest"]?.arr ?: emptyList()
            implemented(name, expect)
            val result = ingest(base, case["batch"]!!)
            when (expect["result"]!!.str) {
                "committed" -> {
                    val done = result as? IngestResult.Ingested
                        ?: fail("$name: refused: ${(result as IngestResult.Refused).errors}")
                    assertNull(expect["errors_contain"], "$name: committed, but the suite expects an error")
                    expect["warnings"]?.arr?.let { want ->
                        assertEquals(want.map { it.str!! }, done.warnings, "$name: warnings")
                    }
                    for (want in expect["warnings_contain"]?.arr ?: emptyList()) {
                        val w = want.str!!
                        assertTrue(done.warnings.any { it.contains(w) }, "$name: no warning contains \"$w\": ${done.warnings}")
                    }
                    for ((n, id) in expect["spawned"]?.obj ?: emptyMap()) {
                        assertEquals(id.int, done.spawned[n], "$name: spawned $n -> ${done.spawned}")
                    }
                    for (p in expect["ops"]?.arr ?: emptyList()) {
                        val predicate = p.obj!!
                        val i = predicate["op"]!!.int!!
                        val path = predicate["path"]!!.str!!
                        val got = at(done.ops[i], path) ?: fail("$name: op $i has nothing at $path: ${done.ops[i]}")
                        val want = predicate["equals"]!!
                        assertTrue(same(got, want), "$name: op $i at $path is $got, expected $want")
                    }
                    checkWorld(name, done.state, world)
                    checkManifest(name, done.state, manifest, "ingested")
                    val baseManifest = parseManifest(suite["base"]!!.toString())
                    val folded = foldLog(baseManifest, listOf(LogEntry(revision = 1, ops = done.ops)))
                    checkManifest(name, folded, manifest, "folded")
                    val undo = expect["undo_last"]?.obj
                    if (undo != null) {
                        val before = foldLog(baseManifest, listOf(LogEntry(revision = 1, ops = done.ops.dropLast(1))))
                        val inverse = computeInverse(done.ops.last(), before)
                        val undone = foldLog(toManifest(done.state), listOf(LogEntry(revision = 2, ops = listOf(inverse))))
                        checkWorld("$name (undo_last)", undone, undo["world"]?.arr ?: emptyList())
                        checkManifest(name, undone, undo["manifest"]?.arr ?: emptyList(), "undo_last")
                    }
                }
                "refused" -> {
                    val refused = result as? IngestResult.Refused ?: fail("$name: committed, expected refused")
                    for (want in expect["errors_contain"]?.arr ?: emptyList()) {
                        val w = want.str!!
                        assertTrue(refused.errors.any { it.contains(w) }, "$name: no error contains \"$w\": ${refused.errors}")
                    }
                    checkWorld(name, base, world)
                    checkManifest(name, base, manifest, "base")
                    assertNull(expect["undo_last"], "$name: a refused batch has nothing to undo")
                }
                else -> fail("$name: unknown expectation ${expect["result"]}")
            }
        }
    }
}
